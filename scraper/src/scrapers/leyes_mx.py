"""
Scraper for leyes-mx.com

URL patterns:
  TOC:      https://leyes-mx.com/codigo_penal_baja_california.htm
  Article:  https://leyes-mx.com/codigo_penal_baja_california/{N}.htm
  bis/ter:  https://leyes-mx.com/codigo_penal_baja_california/320 bis.htm

TOC structure (flat list, no hierarchy markers):
  <ul>
    <li><a href="/codigo_penal_baja_california/1.htm">
      <strong>Artículo 1.</strong> Principio de legalidad
    </a></li>
    ...
  </ul>

Article page structure:
  - Breadcrumb: Inicio > Baja California > Códigos > Código Penal > Artículo N
  - Title: "Código Penal Artículo N. Description"
  - Content in page body (no specific wrapper class)
  - No hierarchy info (book/title/chapter) on individual article pages

NOTE: URLs use literal spaces for suffixed articles (e.g. "320 bis.htm"),
not percent-encoded (%20). httpx handles this transparently.
"""

import re
from collections.abc import AsyncIterator
from urllib.parse import unquote, urljoin

from bs4 import BeautifulSoup

from src.config.codes import CodeConfig
from src.config.settings import ScraperSettings
from src.models.article import ArticleLink, RawArticle
from src.scrapers.base import BaseScraper
from src.utils.http import HttpClient
from src.utils.logging import get_logger

log = get_logger(__name__)

ARTICLE_NUM_RE = re.compile(
    r"Art[ií]culo\s+(\d+o?(?:\.?\s+(?:bis|ter|quater|quinquies|quinqies|sexies|sexties|sextus|septies|octies)(?:\s+\d+)?)?)\b",
    re.IGNORECASE,
)


class LeyesMxScraper(BaseScraper):
    """Scraper for leyes-mx.com legal code pages."""

    def __init__(self, settings: ScraperSettings):
        self.settings = settings
        self.http = HttpClient(settings)

    async def get_article_urls(self, code_config: CodeConfig) -> list[ArticleLink]:
        """
        Parse the TOC page to extract all article links.
        Returns list of ArticleLink with url, article_num_hint, and text.
        """
        log.info("fetching_toc", url=code_config.toc_url, code=code_config.code_id)
        response = await self.http.get(code_config.toc_url)
        soup = BeautifulSoup(response.text, "lxml")

        # Extract the base path from the code's base_url for filtering
        # e.g., "/codigo_penal_baja_california" from the full URL
        base_path = code_config.base_url.rsplit("/", 1)[-1]

        links: list[ArticleLink] = []
        for a_tag in soup.select("ul li a"):
            href = a_tag.get("href", "")
            if not href:
                continue

            # Only keep links whose href contains the code's path segment
            # e.g., "/codigo_penal_baja_california/1.htm"
            if f"/{base_path}/" not in href:
                continue

            text = a_tag.get_text(strip=True)
            match = ARTICLE_NUM_RE.search(text)
            article_num_hint = match.group(1).strip() if match else ""

            full_url = urljoin(code_config.toc_url, href)
            links.append(
                ArticleLink(url=full_url, article_num_hint=article_num_hint, text=text)
            )

        log.info(
            "toc_parsed",
            code=code_config.code_id,
            articles_found=len(links),
        )

        if not links:
            log.warning("no_articles_found", code=code_config.code_id)

        return links

    async def scrape_article(self, url: str, code_config: CodeConfig) -> RawArticle:
        """
        Fetch a single article page and return raw HTML content.
        The article number is extracted from the link text or URL.
        """
        log.debug("scraping_article", url=url)
        response = await self.http.get(url)

        # Extract article number from URL filename
        # URLs may use literal spaces or %20: "320 bis.htm" or "320%20bis.htm"
        filename = url.rsplit("/", 1)[-1].replace(".htm", "")
        article_num_hint = unquote(filename)

        return RawArticle(
            url=url,
            html=response.text,
            article_num_hint=article_num_hint,
        )

    async def scrape_all(
        self, code_config: CodeConfig
    ) -> AsyncIterator[RawArticle]:
        """
        Full scrape: get TOC, then scrape each article sequentially
        with rate limiting.
        """
        links = await self.get_article_urls(code_config)

        for i, link in enumerate(links):
            log.info(
                "scraping_progress",
                code=code_config.code_id,
                current=i + 1,
                total=len(links),
                article=link.article_num_hint,
            )
            try:
                raw = await self.scrape_article(link.url, code_config)
                # Override article_num_hint from TOC link text (more reliable)
                if link.article_num_hint:
                    raw.article_num_hint = link.article_num_hint
                yield raw
            except Exception:
                log.exception(
                    "article_scrape_failed",
                    url=link.url,
                    article=link.article_num_hint,
                )
                continue

    async def close(self) -> None:
        await self.http.close()
