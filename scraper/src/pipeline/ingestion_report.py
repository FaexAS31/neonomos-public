"""
Pipeline ingestion report — observability, error classification, coverage control.

Tracks every document processed, classifies failures, enforces tier coverage,
and generates aggregate reports at the end of a pipeline run.
"""

import json
import time
from dataclasses import dataclass, field
from enum import Enum
from pathlib import Path

from src.utils.logging import get_logger

log = get_logger(__name__)

REPORT_PATH = Path(__file__).parent.parent.parent / "ingestion_report.json"


class ErrorType(str, Enum):
    """Strict taxonomy of document-level errors."""
    NETWORK_ERROR = "NETWORK_ERROR"           # timeouts, DNS, connection refused
    NOT_FOUND = "NOT_FOUND"                   # HTTP 404
    EMPTY_DOCUMENT = "EMPTY_DOCUMENT"         # PDF downloaded but 0 articles parsed (fallback also failed)
    PARSING_FAILURE = "PARSING_FAILURE"        # text extracted but not structured
    UNSUPPORTED_FORMAT = "UNSUPPORTED_FORMAT"  # scanned PDFs, images, no text layer
    WRONG_CONTENT_TYPE = "WRONG_CONTENT_TYPE"  # HTML error page instead of PDF
    CORRUPT_DOCUMENT = "CORRUPT_DOCUMENT"      # PDF that PyMuPDF cannot open
    NO_URL = "NO_URL"                         # no pdf_url configured
    UNKNOWN = "UNKNOWN"                       # uncategorized


class DocumentStatus(str, Enum):
    SUCCESS = "success"
    FAILED = "failed"
    PARTIAL = "partial"  # some articles parsed, but with quality issues
    RAW_TEXT_FALLBACK = "raw_text_fallback"  # section-based fallback ingestion (not an error)


class Tier(int, Enum):
    """Document priority tiers."""
    TIER_1 = 1  # constitucion, codigo — must succeed 100%
    TIER_2 = 2  # ley, organica — high priority
    TIER_3 = 3  # reglamento, nom, bando, tratado — long tail


# Map code_type → tier
TIER_MAP: dict[str, Tier] = {
    "constitucion": Tier.TIER_1,
    "codigo": Tier.TIER_1,
    "ley": Tier.TIER_2,
    "organica": Tier.TIER_2,
    "reglamento": Tier.TIER_3,
    "reglamento_municipal": Tier.TIER_3,
    "nom": Tier.TIER_3,
    "bando": Tier.TIER_3,
    "tratado": Tier.TIER_3,
}


@dataclass
class DocumentResult:
    """Result of processing a single document."""
    code_id: str
    name: str
    code_type: str
    source_url: str
    status: str  # DocumentStatus value
    error_type: str | None = None  # ErrorType value
    error_message: str | None = None
    article_count: int = 0
    articles_inserted: int = 0
    articles_updated: int = 0
    quality_score: float = 0.0
    execution_time_ms: int = 0
    tier: int = 3
    retry_count: int = 0
    needs_manual_fix: bool = False
    document_type: str | None = None

    def to_dict(self) -> dict:
        return {
            "code_id": self.code_id,
            "name": self.name,
            "code_type": self.code_type,
            "source_url": self.source_url,
            "status": self.status,
            "error_type": self.error_type,
            "error_message": self.error_message,
            "article_count": self.article_count,
            "articles_inserted": self.articles_inserted,
            "articles_updated": self.articles_updated,
            "quality_score": self.quality_score,
            "execution_time_ms": self.execution_time_ms,
            "tier": self.tier,
            "retry_count": self.retry_count,
            "needs_manual_fix": self.needs_manual_fix,
            "document_type": self.document_type,
        }


def classify_error(error: Exception, code_id: str) -> tuple[ErrorType, bool]:
    """Classify an error and determine if it needs manual intervention.

    Returns (error_type, needs_manual_fix).
    """
    msg = str(error).lower()

    if "404" in msg or "not found" in msg:
        return ErrorType.NOT_FOUND, True

    if "0 articles" in msg or "returned 0 articles" in msg:
        return ErrorType.EMPTY_DOCUMENT, False

    if "no_pdf_url" in msg or "no pdf url" in msg:
        return ErrorType.NO_URL, True

    if any(w in msg for w in ("timeout", "timed out", "connection refused",
                               "network", "dns", "connection reset",
                               "connection closed", "connection lost")):
        return ErrorType.NETWORK_ERROR, False

    if any(w in msg for w in ("parsing", "parse error", "invalid pdf",
                               "corrupted", "decode")):
        return ErrorType.PARSING_FAILURE, True

    if any(w in msg for w in ("scanned", "image", "ocr", "no text",
                               "scanned_pdf")):
        return ErrorType.UNSUPPORTED_FORMAT, True

    if any(w in msg for w in ("html_response", "html error", "wrong content",
                               "content-type indicates html")):
        return ErrorType.WRONG_CONTENT_TYPE, True

    if any(w in msg for w in ("corrupt_pdf", "pymupdf failed", "corrupt document")):
        return ErrorType.CORRUPT_DOCUMENT, True

    return ErrorType.UNKNOWN, True


def get_tier(code_type: str) -> Tier:
    """Get the priority tier for a code type."""
    return TIER_MAP.get(code_type, Tier.TIER_3)


class IngestionReport:
    """Accumulates results across a full pipeline run and generates reports."""

    def __init__(self, jurisdiction: str):
        self.jurisdiction = jurisdiction
        self.results: list[DocumentResult] = []
        self.start_time = time.time()

    def record_success(
        self,
        code_id: str,
        name: str,
        code_type: str,
        source_url: str,
        article_count: int,
        articles_inserted: int,
        articles_updated: int,
        quality_score: float,
        elapsed_ms: int,
        is_fallback: bool = False,
        document_type: str | None = None,
    ) -> None:
        if is_fallback:
            status = DocumentStatus.RAW_TEXT_FALLBACK
        elif quality_score < 80:
            status = DocumentStatus.PARTIAL
        else:
            status = DocumentStatus.SUCCESS
        result = DocumentResult(
            code_id=code_id,
            name=name,
            code_type=code_type,
            source_url=source_url,
            status=status.value,
            article_count=article_count,
            articles_inserted=articles_inserted,
            articles_updated=articles_updated,
            quality_score=quality_score,
            execution_time_ms=elapsed_ms,
            tier=get_tier(code_type).value,
            document_type=document_type,
        )
        self.results.append(result)
        log.info(
            "document_processed",
            code_id=code_id,
            status=result.status,
            articles=article_count,
            quality=f"{quality_score:.0f}",
            tier=result.tier,
            ms=elapsed_ms,
        )

    def record_failure(
        self,
        code_id: str,
        name: str,
        code_type: str,
        source_url: str,
        error: Exception,
        elapsed_ms: int,
    ) -> None:
        error_type, needs_manual = classify_error(error, code_id)
        result = DocumentResult(
            code_id=code_id,
            name=name,
            code_type=code_type,
            source_url=source_url,
            status=DocumentStatus.FAILED.value,
            error_type=error_type.value,
            error_message=str(error)[:500],
            execution_time_ms=elapsed_ms,
            tier=get_tier(code_type).value,
            needs_manual_fix=needs_manual,
        )
        self.results.append(result)
        log.warning(
            "document_failed",
            code_id=code_id,
            error_type=error_type.value,
            tier=result.tier,
            needs_manual=needs_manual,
            ms=elapsed_ms,
        )

    def generate_report(self) -> dict:
        """Generate the full aggregate report."""
        total = len(self.results)
        if total == 0:
            return {"error": "no documents processed"}

        successes = [r for r in self.results if r.status == DocumentStatus.SUCCESS.value]
        partials = [r for r in self.results if r.status == DocumentStatus.PARTIAL.value]
        fallbacks = [r for r in self.results if r.status == DocumentStatus.RAW_TEXT_FALLBACK.value]
        failures = [r for r in self.results if r.status == DocumentStatus.FAILED.value]

        total_articles = sum(r.article_count for r in self.results)
        successful_count = len(successes) + len(partials) + len(fallbacks)

        # Coverage by tier
        tier_coverage: dict[int, dict] = {}
        for tier_val in (1, 2, 3):
            tier_docs = [r for r in self.results if r.tier == tier_val]
            tier_success = [r for r in tier_docs if r.status != DocumentStatus.FAILED.value]
            tier_coverage[tier_val] = {
                "total": len(tier_docs),
                "success": len(tier_success),
                "failed": len(tier_docs) - len(tier_success),
                "coverage_pct": round(len(tier_success) / len(tier_docs) * 100, 1) if tier_docs else 100.0,
                "articles": sum(r.article_count for r in tier_docs),
            }

        # Failures by error type
        failures_by_type: dict[str, list[dict]] = {}
        for r in failures:
            et = r.error_type or "UNKNOWN"
            if et not in failures_by_type:
                failures_by_type[et] = []
            failures_by_type[et].append({
                "code_id": r.code_id,
                "name": r.name[:80],
                "code_type": r.code_type,
                "source_url": r.source_url,
                "tier": r.tier,
                "needs_manual_fix": r.needs_manual_fix,
                "error": r.error_message[:200] if r.error_message else None,
            })

        # Failures by code_type
        failures_by_code_type: dict[str, int] = {}
        for r in failures:
            failures_by_code_type[r.code_type] = failures_by_code_type.get(r.code_type, 0) + 1

        # Critical failures (Tier 1 only)
        critical_failures = [r.to_dict() for r in failures if r.tier == 1]

        # Documents needing manual fix
        manual_fix_needed = [r.to_dict() for r in failures if r.needs_manual_fix]

        elapsed_total = int((time.time() - self.start_time) * 1000)

        # Documents by document type
        documents_by_type: dict[str, int] = {}
        for r in self.results:
            dt = r.document_type or "unknown"
            documents_by_type[dt] = documents_by_type.get(dt, 0) + 1

        report = {
            "jurisdiction": self.jurisdiction,
            "summary": {
                "total_documents": total,
                "success": len(successes),
                "partial": len(partials),
                "fallback": len(fallbacks),
                "failed": len(failures),
                "success_rate_pct": round(successful_count / total * 100, 1),
                "failure_rate_pct": round(len(failures) / total * 100, 1),
                "total_articles": total_articles,
                "avg_articles_per_document": round(total_articles / successful_count, 1) if successful_count else 0,
                "total_elapsed_ms": elapsed_total,
            },
            "documents_by_type": documents_by_type,
            "tier_coverage": tier_coverage,
            "failures_by_error_type": {
                et: {"count": len(docs), "documents": docs}
                for et, docs in failures_by_type.items()
            },
            "failures_by_code_type": failures_by_code_type,
            "critical_failures_tier1": critical_failures,
            "needs_manual_fix": manual_fix_needed,
        }

        return report

    def print_report(self) -> None:
        """Print a human-readable summary to console."""
        report = self.generate_report()
        if "error" in report:
            print(f"\n  No documents processed.")
            return

        s = report["summary"]
        tc = report["tier_coverage"]

        print(f"\n{'='*70}")
        print(f"  INGESTION REPORT — {self.jurisdiction.upper()}")
        print(f"{'='*70}")
        print(f"\n  Total documents:  {s['total_documents']}")
        print(f"  Success:          {s['success']} ({s['success_rate_pct']}%)")
        print(f"  Partial:          {s['partial']}")
        print(f"  Fallback:         {s.get('fallback', 0)}")
        print(f"  Failed:           {s['failed']} ({s['failure_rate_pct']}%)")
        print(f"  Total articles:   {s['total_articles']}")
        print(f"  Avg articles/doc: {s['avg_articles_per_document']}")
        print(f"  Total time:       {s['total_elapsed_ms'] / 1000:.1f}s")

        # Document type breakdown
        dbt = report.get("documents_by_type", {})
        if dbt:
            print(f"\n  DOCUMENT TYPES:")
            for dt, count in sorted(dbt.items(), key=lambda x: -x[1]):
                print(f"    {dt}: {count}")

        print(f"\n  COVERAGE BY TIER:")
        tier_labels = {1: "Tier 1 (Constitución, Códigos)", 2: "Tier 2 (Leyes, Orgánicas)", 3: "Tier 3 (Reglamentos, etc.)"}
        for tier_val in (1, 2, 3):
            t = tc.get(tier_val, tc.get(str(tier_val), {}))
            if not t or t["total"] == 0:
                continue
            status_icon = "OK" if t["coverage_pct"] >= 95 else "WARN" if t["coverage_pct"] >= 80 else "FAIL"
            print(f"    [{status_icon}] {tier_labels[tier_val]}: {t['success']}/{t['total']} ({t['coverage_pct']}%) — {t['articles']} articles")

        # Failures by error type
        fbet = report["failures_by_error_type"]
        if fbet:
            print(f"\n  FAILURES BY ERROR TYPE:")
            for et, data in sorted(fbet.items(), key=lambda x: -x[1]["count"]):
                print(f"    {et}: {data['count']}")
                for doc in data["documents"][:5]:
                    print(f"      - {doc['code_id']} (tier {doc['tier']})")
                if len(data["documents"]) > 5:
                    print(f"      ... and {len(data['documents']) - 5} more")

        # Critical failures
        cf = report["critical_failures_tier1"]
        if cf:
            print(f"\n  *** CRITICAL: {len(cf)} Tier 1 failures ***")
            for doc in cf:
                print(f"    - {doc['code_id']}: {doc['error_type']}")

        # Manual fixes needed
        mf = report["needs_manual_fix"]
        if mf:
            print(f"\n  NEEDS MANUAL FIX: {len(mf)} documents")
            for doc in mf[:10]:
                print(f"    - {doc['code_id']}: {doc['error_type']} — {doc['source_url'][:80]}")

        print(f"\n{'='*70}\n")

    def save_report(self, path: Path | None = None) -> Path:
        """Save full report + broken document registry to JSON."""
        out = path or REPORT_PATH
        report = self.generate_report()
        report["all_results"] = [r.to_dict() for r in self.results]
        out.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
        log.info("ingestion_report_saved", path=str(out))
        return out

    def check_tier1_coverage(self) -> bool:
        """Returns True if Tier 1 coverage is 100%. Logs error if not."""
        tier1 = [r for r in self.results if r.tier == 1]
        if not tier1:
            return True
        tier1_ok = [r for r in tier1 if r.status != DocumentStatus.FAILED.value]
        if len(tier1_ok) < len(tier1):
            failed = [r.code_id for r in tier1 if r.status == DocumentStatus.FAILED.value]
            log.error(
                "tier1_coverage_failure",
                total=len(tier1),
                success=len(tier1_ok),
                failed_codes=failed,
            )
            return False
        return True
