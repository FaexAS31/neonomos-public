"""
Transforms raw scraped content into structured ParsedArticle objects.

Two modes:
  - HTML (source_type="html"): Parse HTML from web scrapers (leyes-mx.com)
  - Text (source_type="text"): Use pre-extracted text from PDF scrapers

Handles:
  - HTML content extraction from article pages
  - Plain text from PDF extraction
  - Hierarchy assignment (from mapping file or hierarchy_hint)
  - Article number normalization
  - Content cleaning
"""

import re

from bs4 import BeautifulSoup

from src.config.codes import CodeConfig
from src.models.article import ParsedArticle, RawArticle
from src.parsers.article import normalize_article_num
from src.parsers.hierarchy import HierarchyMapping, HierarchyState
from src.utils.logging import get_logger
from src.utils.text import clean_article_content, normalize_whitespace

log = get_logger(__name__)

# Pattern to extract article content from the page
ARTICLE_HEADING_RE = re.compile(
    r"Art[ií]culo\s+(\d+(?:\s+\w+)*?)\.\s*", re.IGNORECASE
)


class ArticleTransformer:
    """Transforms raw scraped content into ParsedArticle objects."""

    def __init__(self, hierarchy_mapping: HierarchyMapping | None = None):
        self.hierarchy_mapping = hierarchy_mapping

    def transform(
        self,
        raw: RawArticle,
        code_config: CodeConfig,
    ) -> ParsedArticle:
        """Transform a raw article into a structured ParsedArticle."""
        if raw.source_type == "text":
            return self._transform_text(raw, code_config)
        return self._transform_html(raw, code_config)

    def _transform_text(
        self,
        raw: RawArticle,
        code_config: CodeConfig,
    ) -> ParsedArticle:
        """Transform plain text from PDF extraction."""
        article_num = (
            normalize_article_num(raw.article_num_hint)
            if raw.article_num_hint
            else "unknown"
        )
        content = normalize_whitespace(raw.html)

        # Use hierarchy from hint (set by PDF extractor) or mapping
        if raw.hierarchy_hint:
            book = raw.hierarchy_hint.get("book", "")
            title = raw.hierarchy_hint.get("title", "")
            chapter = raw.hierarchy_hint.get("chapter", "")
        elif self.hierarchy_mapping:
            state = self.hierarchy_mapping.get_hierarchy(article_num)
            book, title, chapter = state.book, state.title, state.chapter
        else:
            book = title = chapter = ""

        return ParsedArticle(
            code_id=code_config.code_id,
            book=book,
            title=title,
            chapter=chapter,
            article_num=article_num,
            content=content,
            source_url=raw.url,
            source_page_num=raw.page_num_hint,
            reform_date=raw.reform_date,
        )

    def _transform_html(
        self,
        raw: RawArticle,
        code_config: CodeConfig,
    ) -> ParsedArticle:
        """Transform HTML from web scrapers."""
        soup = BeautifulSoup(raw.html, "lxml")

        # Extract article number
        article_num = self._extract_article_num(soup, raw.article_num_hint)

        # Extract content
        content = self._extract_content(soup, article_num)

        # Get hierarchy
        hierarchy = self._get_hierarchy(article_num)

        return ParsedArticle(
            code_id=code_config.code_id,
            book=hierarchy.book,
            title=hierarchy.title,
            chapter=hierarchy.chapter,
            article_num=article_num,
            content=content,
            source_url=raw.url,
        )

    def _extract_article_num(self, soup: BeautifulSoup, hint: str) -> str:
        """Extract and normalize article number from the page."""
        # Try to find article number in headings or page title
        for tag in soup.find_all(["h1", "h2", "h3", "title"]):
            text = tag.get_text(strip=True)
            match = ARTICLE_HEADING_RE.search(text)
            if match:
                return normalize_article_num(match.group(1))

        # Fallback to hint from URL/TOC
        if hint:
            return normalize_article_num(hint)

        log.warning("article_num_not_found", html_len=len(str(soup)))
        return "unknown"

    def _extract_content(self, soup: BeautifulSoup, article_num: str) -> str:
        """Extract the main article text from the page."""
        # Remove script, style, nav, header, footer elements
        for tag in soup.find_all(
            ["script", "style", "nav", "header", "footer", "aside", "form"]
        ):
            tag.decompose()

        # Try to find the main content area
        # leyes-mx.com uses various structures, so we look for the text
        # after the article heading
        body = soup.find("body")
        if not body:
            return clean_article_content(soup.get_text())

        full_text = body.get_text(separator="\n")

        # Find where the article content starts (after "Artículo N.")
        pattern = re.compile(
            rf"Art[ií]culo\s+{re.escape(article_num)}[\w\s]*?\.\s*",
            re.IGNORECASE,
        )
        match = pattern.search(full_text)
        if match:
            content_start = match.end()
            # Content ends at common footer markers or next section
            content_text = full_text[content_start:]

            # Trim at common section boundaries
            end_markers = [
                "Artículos Relacionados",
                "Ver otros artículos",
                "Comentarios",
                "Buscar",
                "Copyright",
                "Todos los derechos",
                "Expertos en",
            ]
            for marker in end_markers:
                idx = content_text.find(marker)
                if idx > 0:
                    content_text = content_text[:idx]
                    break

            return normalize_whitespace(content_text)

        # Fallback: use all text content
        return clean_article_content(full_text)

    def _get_hierarchy(self, article_num: str) -> HierarchyState:
        """Get hierarchy for an article number from mapping."""
        if self.hierarchy_mapping:
            return self.hierarchy_mapping.get_hierarchy(article_num)
        return HierarchyState()
