import hashlib
from dataclasses import dataclass, field
from datetime import datetime


@dataclass
class ParsedArticle:
    """Article as extracted from a scraping source, ready for DB insertion."""

    code_id: str
    book: str
    title: str
    chapter: str
    article_num: str
    content: str
    hierarchy_path: str = ""
    content_hash: str = ""
    source_url: str = ""
    source_page_num: int | None = None
    source_document_id: str | None = None
    last_updated: datetime | None = None
    reform_date: str | None = None  # ISO date string (YYYY-MM-DD) from official source
    embedding: list[float] = field(default_factory=list)

    def __post_init__(self):
        if not self.hierarchy_path:
            self.hierarchy_path = (
                f"{self.book}/{self.title}/{self.chapter}/Art. {self.article_num}"
            )
        if not self.content_hash:
            self.content_hash = hashlib.sha256(
                f"{self.book}|{self.title}|{self.chapter}|{self.content}".encode("utf-8")
            ).hexdigest()

    @property
    def embedding_text(self) -> str:
        """Text format for embedding generation, matching existing seed.ts format."""
        return f"Articulo {self.article_num}. {self.content}"


@dataclass
class RawArticle:
    """Raw scraped content before parsing."""

    url: str
    html: str
    article_num_hint: str = ""
    source_type: str = "html"  # "html" for web sources, "text" for PDF
    hierarchy_hint: dict | None = None  # {"book": "...", "title": "...", "chapter": "..."}
    page_num_hint: int | None = None  # PDF page number where article starts
    reform_date: str | None = None  # ISO date string from official source


@dataclass
class ArticleLink:
    """Link to an article found in a TOC page."""

    url: str
    article_num_hint: str
    text: str = ""
