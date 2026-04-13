"""
Scraper for diputados.gob.mx — Federal laws.

Index page: https://www.diputados.gob.mx/LeyesBiblio/index.htm
PDFs at:    https://www.diputados.gob.mx/LeyesBiblio/pdf/ABBREVIATION.pdf

Strategy:
  1. Download the complete PDF
  2. Extract articles using PdfExtractor
  3. Yield one RawArticle per extracted article

Federal PDFs contain "Última reforma publicada DOF DD-MM-YYYY" on each page.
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

# Extract "Última reforma publicada DOF DD-MM-YYYY" from PDF text
_DOF_REFORM_RE = re.compile(
    r"[ÚU]ltima\s+reforma\s+publicada\s+DOF\s+(\d{1,2}[-/]\d{1,2}[-/]\d{2,4})",
    re.IGNORECASE,
)


class DiputadosScraper(BaseScraper):
    """Scraper for federal laws from diputados.gob.mx."""

    def __init__(self, settings: ScraperSettings):
        self.settings = settings
        self.http = HttpClient(settings)
        self.extractor = PdfExtractor()
        self.raw_pdf_bytes: bytes | None = None
        self.last_classification = None

    async def get_article_urls(self, code_config: CodeConfig) -> list[ArticleLink]:
        raise NotImplementedError(
            "DiputadosScraper is PDF-based. Use scrape_all() instead."
        )

    async def scrape_article(self, url: str, code_config: CodeConfig) -> RawArticle:
        raise NotImplementedError(
            "DiputadosScraper is PDF-based. Use scrape_all() instead."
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

        content_type = response.headers.get("content-type", "")
        classification, articles = self.extractor.classify_and_extract(pdf_bytes, content_type)
        self.last_classification = classification

        # Extract reform date from the first article's content
        reform_date: str | None = None
        if articles:
            reform_date = self._extract_reform_date(articles[0].content)
            if reform_date:
                log.info("reform_date_detected", date=reform_date, code=code_config.code_id)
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
    def _extract_reform_date(text: str) -> str | None:
        """Extract reform date from 'Última reforma publicada DOF' line.

        Returns ISO format YYYY-MM-DD.
        """
        match = _DOF_REFORM_RE.search(text)
        if not match:
            return None
        raw = match.group(1)
        # Parse DD-MM-YYYY or DD/MM/YYYY into ISO
        parts = re.split(r"[-/]", raw)
        if len(parts) != 3:
            return raw
        day, month, year = parts
        if len(year) == 2:
            year = f"20{year}"
        return f"{year}-{month.zfill(2)}-{day.zfill(2)}"

    async def close(self) -> None:
        await self.http.close()
