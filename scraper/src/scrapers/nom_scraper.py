"""
Scraper for Normas Oficiales Mexicanas (NOMs).

NOMs are technical standards published in the DOF (Diario Oficial de la Federación).
This scraper works from a curated catalog of NOM metadata + DOF publication URLs.

Each NOM is treated as a LegalCode, and its sections/articles are extracted as Articles.

NOM structure differs from laws:
  - Sections numbered like: 1. Objetivo, 2. Campo de aplicación, 3. Referencias
  - Sub-sections: 4.1, 4.2, 5.1.1, 5.1.2
  - Tables and figures are skipped (text only)
  - No LIBRO/TITULO/CAPITULO hierarchy — uses top-level section names instead
"""

import re
from collections.abc import AsyncIterator
from dataclasses import dataclass

from src.config.codes import CodeConfig
from src.config.settings import ScraperSettings
from src.models.article import ArticleLink, RawArticle
from src.parsers.pdf_cleaner import clean_pdf_text
from src.scrapers.base import BaseScraper
from src.utils.http import HttpClient
from src.utils.logging import get_logger

import pymupdf

log = get_logger(__name__)


@dataclass
class NomSection:
    """Single section extracted from a NOM PDF."""

    section_num: str  # e.g., "1", "4.1", "5.2.3"
    title: str  # e.g., "Objetivo", "Definiciones"
    content: str
    parent_section: str  # Top-level section name for hierarchy


# Regex to detect NOM section headings like "1. Objetivo" or "4.1.2 Definiciones"
# Matches patterns: "1.", "4.1", "4.1.2", "10.3.1" at the start of a line,
# optionally followed by a title
_NOM_SECTION_RE = re.compile(
    r"^\s*(\d+(?:\.\d+)*)\s*\.?\s+(.+?)$",
    re.MULTILINE,
)

# Stricter pattern for splitting: only match section numbers at the very start
# of a line (no leading whitespace) to avoid matching inline references
_NOM_SECTION_SPLIT_RE = re.compile(
    r"(?=^\d+(?:\.\d+)*\s*\.?\s+\S)",
    re.MULTILINE,
)

# Standard top-level NOM section names (used for hierarchy mapping)
_TOP_LEVEL_SECTIONS = {
    "1": "Objetivo",
    "2": "Campo de aplicación",
    "3": "Referencias",
    "4": "Definiciones",
    "5": "Obligaciones del patrón",
    "6": "Obligaciones de los trabajadores",
    "7": "Condiciones de seguridad",
    "8": "Procedimiento de evaluación",
    "9": "Unidades de verificación",
    "10": "Procedimiento de verificación",
    "11": "Vigilancia",
    "12": "Concordancia",
    "13": "Bibliografía",
    "14": "Transitorios",
}

# Pattern for DOF publication date in NOM text
_DOF_DATE_RE = re.compile(
    r"(?:publicad[oa]\s+en\s+el\s+)?(?:DOF|Diario\s+Oficial)\s+"
    r"(?:el\s+)?(\d{1,2})\s+de\s+(\w+)\s+de\s+(\d{4})",
    re.IGNORECASE,
)


class NomScraper(BaseScraper):
    """Scraper for Normas Oficiales Mexicanas from DOF PDFs."""

    def __init__(self, settings: ScraperSettings):
        self.settings = settings
        self.http = HttpClient(settings)

    async def get_article_urls(self, code_config: CodeConfig) -> list[ArticleLink]:
        raise NotImplementedError(
            "NomScraper is PDF-based. Use scrape_all() instead."
        )

    async def scrape_article(self, url: str, code_config: CodeConfig) -> RawArticle:
        raise NotImplementedError(
            "NomScraper is PDF-based. Use scrape_all() instead."
        )

    async def scrape_all(
        self, code_config: CodeConfig
    ) -> AsyncIterator[RawArticle]:
        """Download NOM PDF, extract sections, yield RawArticle objects."""
        pdf_url = code_config.pdf_url
        if not pdf_url:
            log.error("no_pdf_url", code=code_config.code_id)
            return

        log.info("downloading_nom_pdf", url=pdf_url, code=code_config.code_id)
        response = await self.http.get(pdf_url)
        pdf_bytes = response.content

        # Extract text from PDF
        full_text = self._extract_text_from_pdf(pdf_bytes)
        if not full_text.strip():
            log.error("empty_pdf_text", code=code_config.code_id)
            return

        # Clean PDF artifacts
        cleaned_text = clean_pdf_text(full_text)

        # Extract DOF publication date if present
        dof_date = self._extract_dof_date(cleaned_text)
        if dof_date:
            log.info(
                "dof_date_detected", date=dof_date, code=code_config.code_id
            )

        # Extract NOM sections
        sections = self._extract_nom_sections(cleaned_text)
        log.info(
            "nom_sections_extracted",
            code=code_config.code_id,
            count=len(sections),
        )

        for section in sections:
            # Use top-level section as hierarchy chapter
            parent = section.parent_section
            yield RawArticle(
                url=f"{pdf_url}#sec-{section.section_num}",
                html=section.content,
                article_num_hint=section.section_num,
                source_type="text",
                hierarchy_hint={
                    "book": code_config.name,
                    "title": parent,
                    "chapter": f"Sección {section.section_num}",
                },
            )

    def _extract_text_from_pdf(self, pdf_bytes: bytes) -> str:
        """Extract all text from a PDF, joining pages with newlines."""
        with pymupdf.open(stream=pdf_bytes, filetype="pdf") as doc:
            pages = []
            for page in doc:
                text = page.get_text("text")
                if text:
                    pages.append(text)
            return "\n".join(pages)

    def _extract_nom_sections(self, text: str) -> list[NomSection]:
        """
        Split NOM text into numbered sections.

        NOM sections follow patterns like:
          1. Objetivo
          2. Campo de aplicación
          4.1 Definiciones generales
          5.2.3 Requisitos específicos
        """
        # Split at section boundaries
        chunks = _NOM_SECTION_SPLIT_RE.split(text)

        sections: list[NomSection] = []
        current_top_section = ""

        for chunk in chunks:
            chunk = chunk.strip()
            if not chunk:
                continue

            # Try to extract section number and title from the first line
            match = _NOM_SECTION_RE.match(chunk)
            if not match:
                continue

            section_num = match.group(1)
            title_line = match.group(2).strip()

            # Content is everything after the first line
            first_newline = chunk.find("\n")
            if first_newline > 0:
                content = chunk[first_newline:].strip()
            else:
                # Single-line section (title only, no body)
                content = title_line

            # Track the top-level section for hierarchy
            top_num = section_num.split(".")[0]
            if "." not in section_num:
                # This is a top-level section
                current_top_section = (
                    f"{section_num}. {title_line}"
                    if title_line
                    else f"Sección {section_num}"
                )

            # Skip very short content (likely just a title reference)
            # but keep sections that have meaningful content
            if not content or len(content) < 5:
                # Still record the section for completeness, using title as content
                content = title_line if title_line else section_num

            parent = current_top_section or _TOP_LEVEL_SECTIONS.get(
                top_num, f"Sección {top_num}"
            )

            sections.append(
                NomSection(
                    section_num=section_num,
                    title=title_line,
                    content=content,
                    parent_section=parent,
                )
            )

        return sections

    @staticmethod
    def _extract_dof_date(text: str) -> str | None:
        """Extract DOF publication date from NOM text."""
        match = _DOF_DATE_RE.search(text)
        if match:
            day = match.group(1)
            month = match.group(2)
            year = match.group(3)
            return f"{day} de {month} de {year}"
        return None

    async def close(self) -> None:
        await self.http.close()
