"""
Post-scrape data quality validation.

Runs checks on parsed articles and logs warnings for data issues.
Does NOT block the pipeline — issues are reported but articles still load.
"""

import re
from dataclasses import dataclass, field

from src.models.article import ParsedArticle
from src.utils.logging import get_logger

log = get_logger(__name__)

# Patterns that indicate a legitimately short article (derogated, abrogated, etc.)
DEROGATED_RE = re.compile(
    r"(se\s+derog|derogad[oa]|abrogad[oa]|transitorio|reservad[oa])",
    re.IGNORECASE,
)

# Mojibake indicators (UTF-8 decoded as Latin-1 or similar)
ENCODING_RE = re.compile(r"Ã[­±¡©®¼½¾³]|â€[™œ\x9c\x9d]|Â[°·]")

SHORT_CONTENT_THRESHOLD = 50
MIN_HIERARCHY_DEPTH = 1  # At least "Libro" or "Titulo" expected


@dataclass
class QualityReport:
    """Summary of data quality issues found in a batch of articles."""

    code_id: str
    total_articles: int = 0
    short_content: int = 0
    short_non_derogated: int = 0
    empty_content: int = 0
    encoding_issues: int = 0
    empty_hierarchy: int = 0
    missing_content_hash: int = 0
    duplicate_article_nums: list[str] = field(default_factory=list)

    @property
    def has_warnings(self) -> bool:
        return (
            self.short_non_derogated > 0
            or self.empty_content > 0
            or self.encoding_issues > 0
            or len(self.duplicate_article_nums) > 0
        )

    @property
    def score(self) -> float:
        """Quality score 0-100. Derogated articles don't penalize."""
        if self.total_articles == 0:
            return 0.0
        penalties = (
            (self.empty_content / self.total_articles) * 30
            + (self.short_non_derogated / self.total_articles) * 20
            + (self.encoding_issues / self.total_articles) * 25
            + (self.empty_hierarchy / self.total_articles) * 15
            + (min(len(self.duplicate_article_nums), 10) / 10) * 10
        )
        return max(0.0, 100.0 - penalties)


def validate_articles(
    code_id: str, articles: list[ParsedArticle]
) -> QualityReport:
    """
    Validate a batch of parsed articles and return a quality report.

    Checks:
    1. Empty content
    2. Short content (distinguishes derogated vs real issues)
    3. Encoding issues (mojibake)
    4. Empty hierarchy path
    5. Missing content hash
    6. Duplicate article numbers
    """
    report = QualityReport(code_id=code_id, total_articles=len(articles))

    seen_nums: dict[str, int] = {}

    for article in articles:
        content = article.content.strip() if article.content else ""

        # Empty content
        if not content:
            report.empty_content += 1

        # Short content
        elif len(content) < SHORT_CONTENT_THRESHOLD:
            report.short_content += 1
            if not DEROGATED_RE.search(content):
                report.short_non_derogated += 1
                log.debug(
                    "short_non_derogated_article",
                    code=code_id,
                    article=article.article_num,
                    length=len(content),
                    preview=content[:80],
                )

        # Encoding issues
        if content and ENCODING_RE.search(content):
            report.encoding_issues += 1

        # Hierarchy
        if not (article.hierarchy_path or "").strip():
            report.empty_hierarchy += 1

        # Content hash
        if not article.content_hash:
            report.missing_content_hash += 1

        # Duplicate detection
        num = article.article_num
        seen_nums[num] = seen_nums.get(num, 0) + 1

    report.duplicate_article_nums = [
        num for num, count in seen_nums.items() if count > 1
    ]

    # Log summary
    if report.has_warnings:
        log.warning(
            "quality_issues_detected",
            code=code_id,
            total=report.total_articles,
            empty=report.empty_content,
            short_non_derogated=report.short_non_derogated,
            encoding=report.encoding_issues,
            duplicates=len(report.duplicate_article_nums),
            score=f"{report.score:.1f}",
        )
    else:
        log.info(
            "quality_check_passed",
            code=code_id,
            total=report.total_articles,
            short_derogated=report.short_content,
            empty_hierarchy=report.empty_hierarchy,
            score=f"{report.score:.1f}",
        )

    return report
