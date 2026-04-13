"""
Generic scraper for Baja California municipal norms.

Reusable for all BC municipalities (Mexicali, Ensenada, Tecate,
Playas de Rosarito, San Quintín, San Felipe). Each municipality
publishes PDF regulations on its transparency portal.

Strategy:
  1. Use pdf_url from config (populated by discovery or manually)
  2. Download PDF and extract articles using PdfExtractor
  3. Yield one RawArticle per extracted article

This is a drop-in replacement for TijuanaMuniScraper for other municipalities.
The same scraper class handles all BC municipalities — the municipality
identity comes from the CodeConfig (source, jurisdiction, toc_url, pdf_url).
"""

from collections.abc import AsyncIterator
from urllib.parse import urljoin, unquote

from bs4 import BeautifulSoup

from src.config.codes import CodeConfig
from src.config.settings import ScraperSettings
from src.models.article import ArticleLink, RawArticle
from src.parsers.pdf_extractor import PdfExtractor
from src.scrapers.base import BaseScraper
from src.utils.http import HttpClient
from src.utils.logging import get_logger

log = get_logger(__name__)


class BcMuniScraper(BaseScraper):
    """Generic scraper for BC municipal norms (PDF-based)."""

    def __init__(self, settings: ScraperSettings):
        self.settings = settings
        self.http = HttpClient(settings)
        self.extractor = PdfExtractor()

    async def get_article_urls(self, code_config: CodeConfig) -> list[ArticleLink]:
        raise NotImplementedError(
            "BcMuniScraper is PDF-based. Use scrape_all() instead."
        )

    async def scrape_article(self, url: str, code_config: CodeConfig) -> RawArticle:
        raise NotImplementedError(
            "BcMuniScraper is PDF-based. Use scrape_all() instead."
        )

    async def scrape_all(
        self, code_config: CodeConfig
    ) -> AsyncIterator[RawArticle]:
        """Download PDF, extract articles, yield RawArticle objects."""
        pdf_url = code_config.pdf_url
        if not pdf_url:
            pdf_url = await self._find_pdf_url(code_config)
            if not pdf_url:
                log.error("no_pdf_url", code=code_config.code_id)
                return

        log.info("downloading_pdf", url=pdf_url, code=code_config.code_id)
        response = await self.http.get(pdf_url)
        pdf_bytes = response.content

        articles = self.extractor.extract_from_pdf(pdf_bytes)
        log.info(
            "pdf_articles_extracted",
            code=code_config.code_id,
            count=len(articles),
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
            )

    async def _find_pdf_url(self, code_config: CodeConfig) -> str | None:
        """Search the municipality's index page for a matching PDF."""
        toc_url = code_config.toc_url
        if not toc_url:
            log.warning("no_toc_url", code=code_config.code_id)
            return None

        log.info("searching_index", url=toc_url, code=code_config.code_id)
        response = await self.http.get(toc_url)
        soup = BeautifulSoup(response.text, "lxml")

        pdf_links: list[tuple[str, str]] = []
        for a_tag in soup.find_all("a", href=True):
            href = a_tag["href"]
            if href.upper().endswith(".PDF"):
                absolute_url = urljoin(toc_url, href)
                link_text = a_tag.get_text(strip=True)
                pdf_links.append((link_text, absolute_url))

        # Match by code name keywords
        name_lower = code_config.name.lower()
        keywords = [w for w in name_lower.split() if len(w) > 4]
        for link_text, url in pdf_links:
            decoded = unquote(url).lower()
            filename = decoded.rsplit("/", 1)[-1]
            if any(word in filename for word in keywords):
                log.info("pdf_matched", url=url, code=code_config.code_id)
                return url

        log.warning(
            "no_matching_pdf_found",
            code=code_config.code_id,
            available_pdfs=len(pdf_links),
        )
        return None

    async def close(self) -> None:
        await self.http.close()
