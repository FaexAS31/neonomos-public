from abc import ABC, abstractmethod
from collections.abc import AsyncIterator

from src.config.codes import CodeConfig
from src.models.article import ArticleLink, RawArticle


class BaseScraper(ABC):
    """Abstract interface for all scraper implementations."""

    @abstractmethod
    async def get_article_urls(self, code_config: CodeConfig) -> list[ArticleLink]:
        """Discover all article URLs from the TOC page."""
        ...

    @abstractmethod
    async def scrape_article(self, url: str, code_config: CodeConfig) -> RawArticle:
        """Scrape a single article page, returning raw HTML content."""
        ...

    @abstractmethod
    async def scrape_all(
        self, code_config: CodeConfig
    ) -> AsyncIterator[RawArticle]:
        """Iterate over all articles for a code, yielding raw content."""
        ...
