"""
Classify document type from raw bytes before extraction attempts.

Detects whether a downloaded file is a text PDF, scanned PDF, HTML error page,
corrupt PDF, or empty response — enabling the scraper to handle any format
gracefully and report clearly what it couldn't process.
"""

import shutil
from dataclasses import dataclass
from enum import Enum
from functools import lru_cache

import pymupdf

from src.utils.logging import get_logger

log = get_logger(__name__)

# Minimum characters on a page to consider it a "text" page
_TEXT_PAGE_THRESHOLD = 20


class DocumentType(str, Enum):
    """Type of document detected from raw bytes."""
    TEXT_PDF = "TEXT_PDF"
    SCANNED_PDF = "SCANNED_PDF"
    HTML_RESPONSE = "HTML_RESPONSE"
    CORRUPT_PDF = "CORRUPT_PDF"
    EMPTY_RESPONSE = "EMPTY_RESPONSE"
    UNKNOWN = "UNKNOWN"


@dataclass
class ClassificationResult:
    """Result of classifying a document's type and extractability."""
    document_type: DocumentType
    page_count: int = 0
    text_pages: int = 0
    image_only_pages: int = 0
    total_text_chars: int = 0
    detail: str = ""

    @property
    def is_extractable(self) -> bool:
        """Whether the document can potentially yield articles."""
        return self.document_type in (DocumentType.TEXT_PDF, DocumentType.SCANNED_PDF)

    def to_dict(self) -> dict:
        return {
            "document_type": self.document_type.value,
            "page_count": self.page_count,
            "text_pages": self.text_pages,
            "image_only_pages": self.image_only_pages,
            "total_text_chars": self.total_text_chars,
            "detail": self.detail,
        }


@lru_cache(maxsize=1)
def check_tesseract_available() -> bool:
    """Check if Tesseract OCR is installed and available on PATH."""
    available = shutil.which("tesseract") is not None
    if available:
        log.debug("tesseract_available")
    else:
        log.debug("tesseract_not_available")
    return available


def classify_document(
    data: bytes,
    content_type: str | None = None,
) -> ClassificationResult:
    """Classify a document from its raw bytes.

    Args:
        data: Raw bytes of the downloaded file.
        content_type: HTTP Content-Type header value, if available.

    Returns:
        ClassificationResult with document type and page statistics.
    """
    # Empty or near-empty response
    if len(data) < 16:
        return ClassificationResult(
            document_type=DocumentType.EMPTY_RESPONSE,
            total_text_chars=len(data),
            detail=f"Response too small ({len(data)} bytes)",
        )

    # Check for HTML response (server error pages, 404s, etc.)
    # Check content-type header first
    if content_type and "text/html" in content_type.lower():
        return ClassificationResult(
            document_type=DocumentType.HTML_RESPONSE,
            total_text_chars=len(data),
            detail=f"Content-Type indicates HTML: {content_type}",
        )

    # Check magic bytes — PDF starts with %PDF-
    has_pdf_magic = data[:5] == b"%PDF-"

    if not has_pdf_magic:
        # Check for HTML markers in first 1024 bytes
        head = data[:1024].lower()
        if b"<!doctype" in head or b"<html" in head:
            return ClassificationResult(
                document_type=DocumentType.HTML_RESPONSE,
                total_text_chars=len(data),
                detail="HTML content detected (no PDF magic bytes)",
            )
        return ClassificationResult(
            document_type=DocumentType.UNKNOWN,
            total_text_chars=len(data),
            detail=f"Unrecognized format ({len(data)} bytes, no PDF magic)",
        )

    # It's a PDF — open with PyMuPDF and analyze pages
    try:
        with pymupdf.open(stream=data, filetype="pdf") as doc:
            page_count = len(doc)
            text_pages = 0
            image_only_pages = 0
            total_chars = 0

            for page in doc:
                text = page.get_text("text") or ""
                char_count = len(text.strip())
                total_chars += char_count

                if char_count > _TEXT_PAGE_THRESHOLD:
                    text_pages += 1
                else:
                    # Check if page has images (scanned content)
                    images = page.get_images()
                    if images:
                        image_only_pages += 1

            # Classify based on page analysis
            if text_pages == 0 and image_only_pages > 0:
                doc_type = DocumentType.SCANNED_PDF
                detail = (
                    f"Scanned PDF: {page_count} pages, "
                    f"{image_only_pages} image-only, {total_chars} chars extracted"
                )
            elif text_pages == 0 and image_only_pages == 0:
                doc_type = DocumentType.SCANNED_PDF
                detail = (
                    f"Empty PDF: {page_count} pages, no text or images detected"
                )
            else:
                doc_type = DocumentType.TEXT_PDF
                detail = (
                    f"Text PDF: {page_count} pages, "
                    f"{text_pages} with text, {total_chars} total chars"
                )

            return ClassificationResult(
                document_type=doc_type,
                page_count=page_count,
                text_pages=text_pages,
                image_only_pages=image_only_pages,
                total_text_chars=total_chars,
                detail=detail,
            )

    except Exception as exc:
        return ClassificationResult(
            document_type=DocumentType.CORRUPT_PDF,
            total_text_chars=0,
            detail=f"PyMuPDF failed to open: {exc}",
        )
