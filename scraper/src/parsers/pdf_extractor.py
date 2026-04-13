"""
Extract individual articles from Mexican legal PDF documents.

Strategy:
  1. Extract full text from PDF using pymupdf
  2. Clean page artifacts (headers, footers, page numbers)
  3. Split text at article boundaries using regex
  4. Track hierarchy (LIBRO/TÍTULO/CAPÍTULO) inline using HierarchyTracker
  5. Normalize article numbers
  6. Handle TRANSITORIOS section

Supports both federal and state PDF formats:
  - Federal (diputados.gob.mx): "Artículo 1o.- ..."
  - State (congresobc.gob.mx): "ARTÍCULO 1.- ..." or "Artículo 1.- ..."
"""

import re
from dataclasses import dataclass

import pymupdf

from src.parsers.article import normalize_article_num
from src.parsers.document_classifier import (
    ClassificationResult,
    DocumentType,
    check_tesseract_available,
    classify_document,
)
from src.parsers.hierarchy import HierarchyState, HierarchyTracker
from src.parsers.pdf_cleaner import clean_pdf_text
from src.utils.logging import get_logger

log = get_logger(__name__)


@dataclass
class ExtractedArticle:
    """Single article extracted from a PDF."""

    article_num: str
    content: str
    hierarchy: HierarchyState
    page_start: int = 0
    page_end: int = 0


# Regex to split text at article boundaries (lookahead, doesn't consume)
# Case-insensitive to handle both "Artículo" and "ARTICULO" variants.
# \s+ handles tabs, non-breaking spaces, and multiple spaces between word and number.
ARTICLE_SPLIT_RE = re.compile(
    r"(?=\n[\s\t]*Art[ií]culo\s+\d+)",
    re.IGNORECASE,
)

# Extract article number from the opening line of an article chunk
ARTICLE_NUM_EXTRACT_RE = re.compile(
    r"Art[ií]culo\s+(\d+(?:o\.?)?\s*(?:bis|ter|quater|quinquies|quinqies|sexies|sexties|sextus|septies|octies)?(?:\s+\d+)?)\s*[.\-–—]",
    re.IGNORECASE,
)

# Detect TRANSITORIOS section
TRANSITORIOS_RE = re.compile(
    r"^\s*(?:ART[ÍI]CULOS?\s+)?TRANSITORIOS?\s*$",
    re.IGNORECASE | re.MULTILINE,
)

# Transitorio article numbering (PRIMERO, SEGUNDO, etc. or Primero.-, Segundo.-)
TRANSITORIO_NUM_RE = re.compile(
    r"^\s*(PRIMERO|PRIMER|SEGUNDO|TERCERO|CUARTO|QUINTO|SEXTO|S[ÉE]PTIMO|OCTAVO|NOVENO|"
    r"D[ÉE]CIMO|UND[ÉE]CIMO|DUOD[ÉE]CIMO|[ÚU]NICO)\s*[.\-–—]",
    re.IGNORECASE | re.MULTILINE,
)

# Deduplicated mapping of Spanish ordinals to numbers.
# "primero" and "primer" both map to "1" (distinct ordinals, same value).
_TRANSITORIO_ORDINALS = {
    "primero": "1", "primer": "1",
    "segundo": "2",
    "tercero": "3",
    "cuarto": "4",
    "quinto": "5",
    "sexto": "6",
    "septimo": "7", "séptimo": "7",
    "octavo": "8",
    "noveno": "9",
    "decimo": "10", "décimo": "10",
    "unico": "1", "único": "1",
    "undecimo": "11", "undécimo": "11",
    "duodecimo": "12", "duodécimo": "12",
}


class PdfExtractor:
    """Extracts individual articles from Mexican legal PDF documents."""

    def extract_text_from_pdf(self, pdf_bytes: bytes) -> str:
        """Extract all text from a PDF, joining pages with newlines."""
        with pymupdf.open(stream=pdf_bytes, filetype="pdf") as doc:
            pages = []
            for page in doc:
                text = page.get_text("text")
                if text:
                    pages.append(text)
            return "\n".join(pages)

    def extract_text_with_pages(self, pdf_bytes: bytes) -> list[tuple[int, str]]:
        """Extract text per page, returning (page_number, text) tuples (1-indexed)."""
        with pymupdf.open(stream=pdf_bytes, filetype="pdf") as doc:
            result = []
            for i, page in enumerate(doc):
                text = page.get_text("text")
                if text:
                    result.append((i + 1, text))
            return result

    def extract_articles(self, full_text: str) -> list[ExtractedArticle]:
        """
        Split cleaned text into individual articles with hierarchy tracking.

        1. Process text line-by-line to track hierarchy state
        2. Split at article boundaries
        3. Extract article number and content from each chunk
        4. Handle TRANSITORIOS at the end
        """
        cleaned = clean_pdf_text(full_text)

        # Pre-process: normalize tabs and non-breaking spaces to regular spaces
        # so article split regex matches consistently across PDF extraction formats.
        cleaned = cleaned.replace("\t", " ").replace("\xa0", " ")

        # Build a map of line positions to hierarchy state
        tracker = HierarchyTracker()
        lines = cleaned.split("\n")
        hierarchy_at_line: dict[int, HierarchyState] = {}

        for i, line in enumerate(lines):
            result = tracker.process_line(line)
            if result in ("book", "title", "chapter"):
                hierarchy_at_line[i] = tracker.get_state()

        # Check for TRANSITORIOS section
        transitorios_pos = None
        trans_match = TRANSITORIOS_RE.search(cleaned)
        if trans_match:
            transitorios_pos = trans_match.start()

        # Split main body (before TRANSITORIOS) into article chunks
        main_text = cleaned[:transitorios_pos] if transitorios_pos else cleaned
        chunks = ARTICLE_SPLIT_RE.split(main_text)

        articles: list[ExtractedArticle] = []
        current_hierarchy = HierarchyState()

        for chunk in chunks:
            chunk = chunk.strip()
            if not chunk:
                continue

            # Update hierarchy from any markers in this chunk
            for line in chunk.split("\n"):
                line_stripped = line.strip()
                result = None
                # Check hierarchy markers in chunk
                from src.parsers.hierarchy import BOOK_RE, TITLE_RE, CHAPTER_RE
                if BOOK_RE.match(line_stripped):
                    m = BOOK_RE.match(line_stripped)
                    current_hierarchy = HierarchyState(
                        book=f"Libro {m.group(1).strip()}",
                        title=current_hierarchy.title,
                        chapter=current_hierarchy.chapter,
                    )
                elif TITLE_RE.match(line_stripped):
                    m = TITLE_RE.match(line_stripped)
                    current_hierarchy = HierarchyState(
                        book=current_hierarchy.book,
                        title=f"Título {m.group(1).strip()}",
                        chapter=current_hierarchy.chapter,
                    )
                elif CHAPTER_RE.match(line_stripped):
                    m = CHAPTER_RE.match(line_stripped)
                    current_hierarchy = HierarchyState(
                        book=current_hierarchy.book,
                        title=current_hierarchy.title,
                        chapter=f"Capítulo {m.group(1).strip()}",
                    )

            # Try to extract article number
            num_match = ARTICLE_NUM_EXTRACT_RE.search(chunk)
            if not num_match:
                continue  # Not an article chunk (preamble, etc.)

            raw_num = num_match.group(1).strip()
            article_num = normalize_article_num(raw_num)

            # Content is everything after the "Artículo N.-" prefix
            content_start = num_match.end()
            content = chunk[content_start:].strip()

            if not content:
                continue

            articles.append(
                ExtractedArticle(
                    article_num=article_num,
                    content=content,
                    hierarchy=HierarchyState(
                        book=current_hierarchy.book,
                        title=current_hierarchy.title,
                        chapter=current_hierarchy.chapter,
                    ),
                )
            )

        # Extract TRANSITORIOS if present
        if transitorios_pos is not None:
            trans_articles = self._extract_transitorios(
                cleaned[transitorios_pos:]
            )
            articles.extend(trans_articles)

        log.info("pdf_articles_extracted", count=len(articles))
        return articles

    def classify_and_extract(
        self,
        data: bytes,
        content_type: str | None = None,
    ) -> tuple[ClassificationResult, list[ExtractedArticle]]:
        """Classify document type, then extract articles if possible.

        Wraps existing extract_from_pdf with upfront document classification.
        Non-extractable document types return empty articles with classification.
        """
        classification = classify_document(data, content_type)

        log.info(
            "document_classified",
            type=classification.document_type.value,
            pages=classification.page_count,
            text_pages=classification.text_pages,
            image_only_pages=classification.image_only_pages,
            chars=classification.total_text_chars,
        )

        if classification.document_type in (
            DocumentType.HTML_RESPONSE,
            DocumentType.CORRUPT_PDF,
            DocumentType.EMPTY_RESPONSE,
        ):
            log.warning(
                "document_not_extractable",
                type=classification.document_type.value,
                detail=classification.detail,
            )
            return classification, []

        if classification.document_type == DocumentType.SCANNED_PDF:
            if not check_tesseract_available():
                log.warning(
                    "scanned_pdf_skipped_no_tesseract",
                    pages=classification.page_count,
                    image_pages=classification.image_only_pages,
                    detail="Install tesseract-ocr tesseract-ocr-spa for OCR extraction",
                )
                return classification, []

        # TEXT_PDF, SCANNED_PDF (with tesseract), or UNKNOWN — try extraction
        articles = self.extract_from_pdf(data)
        return classification, articles

    def extract_from_pdf(self, pdf_bytes: bytes) -> list[ExtractedArticle]:
        """Extract text from PDF bytes, extract articles, and map to pages.

        Extraction tiers:
        1. PyMuPDF text extraction → standard article splitting
        2. Section-based fallback (if text exists but no articles found)
        3. OCR via PyMuPDF (if PDF is scanned/image-only — no text layer)

        If standard article extraction returns empty but text exists,
        falls back to section-based splitting (for gazette-style PDFs).
        """
        page_texts = self.extract_text_with_pages(pdf_bytes)
        full_text = "\n".join(text for _, text in page_texts)

        # Tier 3: OCR fallback for scanned PDFs with no text layer
        if not full_text.strip():
            log.warning("pdf_no_text_layer_trying_ocr")
            page_texts = self._ocr_extract(pdf_bytes)
            full_text = "\n".join(text for _, text in page_texts)
            if full_text.strip():
                log.info("ocr_text_extracted", chars=len(full_text))
            else:
                log.error("ocr_extraction_failed_no_text")
                return []

        articles = self.extract_articles(full_text)

        if not articles and full_text.strip():
            log.warning(
                "article_extraction_empty_using_fallback",
                chars=len(full_text),
            )
            articles = self.extract_sections_fallback(full_text, page_texts)

        # Map articles to page numbers by searching for their content
        if page_texts and articles:
            self._assign_page_numbers(articles, page_texts)

        return articles

    def _ocr_extract(self, pdf_bytes: bytes) -> list[tuple[int, str]]:
        """OCR fallback: render PDF pages as images and extract text via PyMuPDF's built-in OCR.

        Uses pymupdf's Tesseract integration if available, otherwise renders to
        pixmap and does basic text extraction from the rendered page.
        """
        result: list[tuple[int, str]] = []
        try:
            with pymupdf.open(stream=pdf_bytes, filetype="pdf") as doc:
                for i, page in enumerate(doc):
                    try:
                        # PyMuPDF 1.24+ supports get_text("text", flags=pymupdf.TEXT_PRESERVE_WHITESPACE)
                        # with OCR if Tesseract is installed. Try the OCR path first.
                        text = page.get_text("text", flags=pymupdf.TEXT_DEHYPHENATE)
                        if text and text.strip():
                            result.append((i + 1, text))
                            continue

                        # Render page as high-res pixmap, then use get_text on the rendered version
                        # This forces PyMuPDF to re-analyze the page visually
                        tp = page.get_textpage_ocr(dpi=300, full=True)
                        text = page.get_text("text", textpage=tp)
                        if text and text.strip():
                            result.append((i + 1, text))
                    except Exception:
                        log.debug("ocr_page_failed", page=i + 1)
                        continue
        except Exception:
            log.exception("ocr_document_failed")

        return result

    def extract_sections_fallback(
        self,
        full_text: str,
        page_texts: list[tuple[int, str]],
    ) -> list[ExtractedArticle]:
        """Fallback extraction for gazette-style PDFs without Artículo patterns.

        3-tier splitting strategy:
        1. Uppercase headings (lines ≥10 chars, >80% uppercase) as section boundaries
        2. Page breaks if <2 heading sections found
        3. Character chunks (~2000 chars at paragraph breaks) if pages too long
        """
        cleaned = clean_pdf_text(full_text)
        if not cleaned.strip():
            return []

        # Tier 1: Try uppercase heading boundaries on RAW text (before case normalization)
        sections = self._split_by_headings(full_text)
        if len(sections) >= 2:
            # Clean the content of each section after splitting
            sections = [
                (heading, clean_pdf_text(content))
                for heading, content in sections
            ]
            sections = [(h, c) for h, c in sections if c.strip()]
            if len(sections) >= 2:
                log.info("fallback_split_by_headings", sections=len(sections))
                return self._sections_to_articles(sections)

        # Tier 2: Try page breaks
        if len(page_texts) >= 2:
            sections = self._split_by_pages(page_texts)
            # Check if any page is excessively long (>4000 chars) — chunk it
            needs_chunking = any(len(s[1]) > 4000 for s in sections)
            if not needs_chunking:
                log.info("fallback_split_by_pages", sections=len(sections))
                return self._sections_to_articles(sections)

        # Tier 3: Character chunks at paragraph breaks
        sections = self._split_by_chunks(cleaned, chunk_size=2000)
        log.info("fallback_split_by_chunks", sections=len(sections))
        return self._sections_to_articles(sections)

    def _split_by_headings(self, text: str) -> list[tuple[str, str]]:
        """Split text at uppercase heading boundaries.

        Returns list of (heading, content) tuples.
        """
        lines = text.split("\n")
        sections: list[tuple[str, str]] = []
        current_heading = "Sección inicial"
        current_lines: list[str] = []

        for line in lines:
            stripped = line.strip()
            if self._is_heading(stripped):
                # Save previous section if it has content
                if current_lines:
                    content = "\n".join(current_lines).strip()
                    if content:
                        sections.append((current_heading, content))
                current_heading = stripped
                current_lines = []
            else:
                current_lines.append(line)

        # Don't forget the last section
        if current_lines:
            content = "\n".join(current_lines).strip()
            if content:
                sections.append((current_heading, content))

        return sections

    def _is_heading(self, line: str) -> bool:
        """Check if a line looks like an uppercase heading (≥10 chars, >80% uppercase)."""
        if len(line) < 10:
            return False
        alpha_chars = [c for c in line if c.isalpha()]
        if not alpha_chars:
            return False
        upper_ratio = sum(1 for c in alpha_chars if c.isupper()) / len(alpha_chars)
        return upper_ratio > 0.8

    def _split_by_pages(
        self, page_texts: list[tuple[int, str]]
    ) -> list[tuple[str, str]]:
        """Split by PDF page boundaries.

        Returns list of (heading, content) tuples.
        """
        sections: list[tuple[str, str]] = []
        for page_num, text in page_texts:
            cleaned = clean_pdf_text(text).strip()
            if cleaned:
                sections.append((f"Página {page_num}", cleaned))
        return sections

    def _split_by_chunks(
        self, text: str, chunk_size: int = 2000
    ) -> list[tuple[str, str]]:
        """Split text into chunks of ~chunk_size chars at paragraph breaks.

        Returns list of (heading, content) tuples.
        """
        paragraphs = re.split(r"\n\s*\n", text)
        sections: list[tuple[str, str]] = []
        current_chunk: list[str] = []
        current_len = 0
        section_num = 0

        for para in paragraphs:
            para = para.strip()
            if not para:
                continue

            if current_len + len(para) > chunk_size and current_chunk:
                section_num += 1
                content = "\n\n".join(current_chunk)
                sections.append((f"Sección {section_num}", content))
                current_chunk = [para]
                current_len = len(para)
            else:
                current_chunk.append(para)
                current_len += len(para)

        # Last chunk
        if current_chunk:
            section_num += 1
            content = "\n\n".join(current_chunk)
            sections.append((f"Sección {section_num}", content))

        return sections

    def _sections_to_articles(
        self, sections: list[tuple[str, str]]
    ) -> list[ExtractedArticle]:
        """Convert (heading, content) pairs into ExtractedArticle objects with SEC-N numbering."""
        articles: list[ExtractedArticle] = []
        seq = 0
        for heading, content in sections:
            if not content.strip():
                continue
            seq += 1
            articles.append(
                ExtractedArticle(
                    article_num=f"SEC-{seq}",
                    content=content,
                    hierarchy=HierarchyState(
                        book=heading,
                        title=heading,
                        chapter="",
                    ),
                )
            )
        return articles

    def _assign_page_numbers(
        self,
        articles: list[ExtractedArticle],
        page_texts: list[tuple[int, str]],
    ) -> None:
        """Assign page_start to articles by matching content to pages.

        Uses 200-char snippets to reduce false positives from pages with
        identical short prefixes (e.g., "Se impondrá prisión de...").
        """
        for article in articles:
            snippet = article.content[:200].strip()
            if not snippet:
                continue
            for page_num, page_text in page_texts:
                if snippet in page_text:
                    article.page_start = page_num
                    break

    def _extract_transitorios(self, text: str) -> list[ExtractedArticle]:
        """Extract articles from the TRANSITORIOS section."""
        articles: list[ExtractedArticle] = []
        hierarchy = HierarchyState(
            book="Transitorios", title="Transitorios", chapter="Transitorios"
        )

        matches = list(TRANSITORIO_NUM_RE.finditer(text))
        if not matches:
            return articles

        for i, match in enumerate(matches):
            ordinal = match.group(1).lower()
            num = _TRANSITORIO_ORDINALS.get(ordinal, str(i + 1))
            article_num = f"TRANSITORIO {num}"

            start = match.end()
            end = matches[i + 1].start() if i + 1 < len(matches) else len(text)
            content = text[start:end].strip()

            if content:
                articles.append(
                    ExtractedArticle(
                        article_num=article_num,
                        content=content,
                        hierarchy=hierarchy,
                    )
                )

        return articles
