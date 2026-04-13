"""
Scraper for Tijuana municipal norms — Gaceta Municipal.

Source: tijuana.gob.mx/dependencias/Cabildo/gaceta_municipal.aspx
Format: HTML index page linking to PDF documents (acuerdos, dictamenes, reglamentos)

Strategy:
  1. Fetch the Gaceta Municipal index page
  2. Parse HTML to find all PDF links
  3. Filter for regulatory documents (REGLAMENTO, BANDO, MANUAL, ACUERDO)
  4. Download each PDF and extract articles using PdfExtractor
  5. Yield one RawArticle per extracted article
"""

import re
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

GACETA_URL = "https://www.tijuana.gob.mx/dependencias/Cabildo/gaceta_municipal.aspx"
TIJUANA_BASE = "https://www.tijuana.gob.mx/"

# Document type keywords to filter regulatory PDFs
_REGULATORY_KEYWORDS = re.compile(
    r"(REGLAMENTO|BANDO|MANUAL|ACUERDO|DICTAMEN|LINEAMIENTO)",
    re.IGNORECASE,
)


class TijuanaMuniScraper(BaseScraper):
    """Scraper for Tijuana municipal norms from tijuana.gob.mx."""

    def __init__(self, settings: ScraperSettings):
        self.settings = settings
        self.http = HttpClient(settings)
        self.extractor = PdfExtractor()

    async def get_article_urls(self, code_config: CodeConfig) -> list[ArticleLink]:
        raise NotImplementedError(
            "TijuanaMuniScraper is PDF-based. Use scrape_all() instead."
        )

    async def scrape_article(self, url: str, code_config: CodeConfig) -> RawArticle:
        raise NotImplementedError(
            "TijuanaMuniScraper is PDF-based. Use scrape_all() instead."
        )

    async def scrape_all(
        self, code_config: CodeConfig
    ) -> AsyncIterator[RawArticle]:
        """Download PDF, extract articles, yield RawArticle objects.

        If code_config.pdf_url is set, downloads that specific PDF.
        Otherwise, fetches the Gaceta index page and finds the matching PDF.
        """
        pdf_url = code_config.pdf_url
        if not pdf_url:
            # Try to find the PDF from the Gaceta index page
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
        """Search the Gaceta index page for a PDF matching this code's name."""
        toc_url = code_config.toc_url or GACETA_URL
        log.info("searching_gaceta_index", url=toc_url, code=code_config.code_id)

        response = await self.http.get(toc_url)
        soup = BeautifulSoup(response.text, "lxml")
        pdf_links = self._extract_pdf_links(soup, toc_url)

        # Try to match by code name keywords
        name_lower = code_config.name.lower()
        for link_text, url in pdf_links:
            decoded = unquote(url).lower()
            filename = decoded.rsplit("/", 1)[-1]
            # Check if the filename contains keywords from the code name
            if any(word in filename for word in name_lower.split() if len(word) > 4):
                log.info("pdf_matched", url=url, code=code_config.code_id)
                return url

        log.warning(
            "no_matching_pdf_found",
            code=code_config.code_id,
            available_pdfs=len(pdf_links),
        )
        return None

    @staticmethod
    def _extract_pdf_links(soup: BeautifulSoup, base_url: str) -> list[tuple[str, str]]:
        """Extract all PDF links from the page, returning (link_text, absolute_url) tuples."""
        pdf_links: list[tuple[str, str]] = []
        for a_tag in soup.find_all("a", href=True):
            href = a_tag["href"]
            if href.upper().endswith(".PDF"):
                absolute_url = urljoin(base_url, href)
                link_text = a_tag.get_text(strip=True)
                pdf_links.append((link_text, absolute_url))
        return pdf_links

    @staticmethod
    def get_regulatory_pdfs(
        pdf_links: list[tuple[str, str]],
    ) -> list[tuple[str, str]]:
        """Filter PDF links to only regulatory documents."""
        regulatory: list[tuple[str, str]] = []
        for link_text, url in pdf_links:
            decoded_url = unquote(url)
            filename = decoded_url.rsplit("/", 1)[-1]
            if _REGULATORY_KEYWORDS.search(filename) or _REGULATORY_KEYWORDS.search(
                link_text
            ):
                regulatory.append((link_text, url))
        return regulatory

    async def close(self) -> None:
        await self.http.close()
