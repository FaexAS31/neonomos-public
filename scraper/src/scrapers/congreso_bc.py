"""
Scraper for congresobc.gob.mx — Baja California state laws.

Index page: https://www.congresobc.gob.mx/Trabajolegislativo/Leyes
PDFs at:    https://www.congresobc.gob.mx/Documentos/ProcesoParlamentario/Leyes/TOMO_X/YYYYMMDD_FILENAME.PDF

Strategy:
  1. Download the complete PDF
  2. Extract articles using PdfExtractor
  3. Yield one RawArticle per extracted article

The date in PDF filenames (YYYYMMDD) indicates the last reform date.
"""

import re
from collections.abc import AsyncIterator

from src.config.codes import CodeConfig
from src.config.settings import ScraperSettings
from src.models.article import ArticleLink, RawArticle
from src.parsers.pdf_extractor import PdfExtractor
from src.scrapers.base import BaseScraper
from src.utils.http import HttpClient
from src.utils.logging import get_logger

log = get_logger(__name__)

# Extract date from CongresoBC PDF filename: "20260227_LEYRESPADMTRA.PDF"
_FILENAME_DATE_RE = re.compile(r"/(\d{8})_[^/]+\.PDF$", re.IGNORECASE)


class CongresoBcScraper(BaseScraper):
    """Scraper for Baja California state laws from congresobc.gob.mx."""

    def __init__(self, settings: ScraperSettings):
        self.settings = settings
        self.http = HttpClient(settings)
        self.extractor = PdfExtractor()
        self.raw_pdf_bytes: bytes | None = None
        self.last_classification = None

    async def get_article_urls(self, code_config: CodeConfig) -> list[ArticleLink]:
        raise NotImplementedError(
            "CongresoBcScraper is PDF-based. Use scrape_all() instead."
        )

    async def scrape_article(self, url: str, code_config: CodeConfig) -> RawArticle:
        raise NotImplementedError(
            "CongresoBcScraper is PDF-based. Use scrape_all() instead."
        )

    async def scrape_all(
        self, code_config: CodeConfig
    ) -> AsyncIterator[RawArticle]:
        """Download PDF, extract articles, yield RawArticle objects."""
        pdf_url = code_config.pdf_url
        if not pdf_url:
            log.error("no_pdf_url", code=code_config.code_id)
            return

        log.info("downloading_pdf", url=pdf_url, code=code_config.code_id)
        response = await self.http.get(pdf_url)
        pdf_bytes = response.content
        self.raw_pdf_bytes = pdf_bytes

        reform_date = self.get_reform_date(pdf_url)
        if reform_date:
            log.info("reform_date_detected", date=reform_date, code=code_config.code_id)

        content_type = response.headers.get("content-type", "")
        classification, articles = self.extractor.classify_and_extract(pdf_bytes, content_type)
        self.last_classification = classification
        log.info(
            "pdf_articles_extracted",
            code=code_config.code_id,
            count=len(articles),
            document_type=classification.document_type.value,
        )

        for article in articles:
            yield RawArticle(
                url=f"{pdf_url}#art-{article.article_num}",
                html=article.content,
                article_num_hint=article.article_num,
                source_type="text",
                hierarchy_hint={
                    "book": article.hierarchy.book,
                    "title": article.hierarchy.title,
                    "chapter": article.hierarchy.chapter,
                },
                page_num_hint=article.page_start or None,
                reform_date=reform_date,
            )

    @staticmethod
    def get_reform_date(pdf_url: str) -> str | None:
        """
        Extract reform date from CongresoBC PDF filename.

        CongresoBC uses two formats:
          - YYYYMMDD (most): '20260227_LEYRESPADMTRA.PDF' -> '2026-02-27'
          - DDMMYYYY (some):  '30112018_LEYASOCIACIONESPP.PDF' -> '2018-11-30'

        Disambiguation: try YYYYMMDD first with month/day validation.
        If invalid, try DDMMYYYY. Log warning if ambiguous.
        """
        match = _FILENAME_DATE_RE.search(pdf_url)
        if not match:
            return None
        d = match.group(1)

        # Try YYYYMMDD first
        y1, m1, d1 = int(d[:4]), int(d[4:6]), int(d[6:8])
        yyyymmdd_valid = 1900 <= y1 <= 2100 and 1 <= m1 <= 12 and 1 <= d1 <= 31

        # Try DDMMYYYY
        d2, m2, y2 = int(d[:2]), int(d[2:4]), int(d[4:8])
        ddmmyyyy_valid = 1900 <= y2 <= 2100 and 1 <= m2 <= 12 and 1 <= d2 <= 31

        if yyyymmdd_valid and ddmmyyyy_valid:
            # Both valid — use heuristic: if first 4 > 2100, it's DDMMYYYY
            # (in practice, YYYYMMDD years are always <= 2100)
            log.warning(
                "ambiguous_date_format",
                raw=d,
                yyyymmdd=f"{y1:04d}-{m1:02d}-{d1:02d}",
                ddmmyyyy=f"{y2:04d}-{m2:02d}-{d2:02d}",
                chosen="YYYYMMDD",
            )
            return f"{y1:04d}-{m1:02d}-{d1:02d}"
        elif yyyymmdd_valid:
            return f"{y1:04d}-{m1:02d}-{d1:02d}"
        elif ddmmyyyy_valid:
            return f"{y2:04d}-{m2:02d}-{d2:02d}"
        else:
            log.error("invalid_date_in_filename", raw=d, url=pdf_url)
            return None

    async def close(self) -> None:
        await self.http.close()
