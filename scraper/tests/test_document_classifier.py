"""Tests for document_classifier module."""

import pymupdf
import pytest

from src.parsers.document_classifier import (
    ClassificationResult,
    DocumentType,
    check_tesseract_available,
    classify_document,
)
from src.parsers.pdf_extractor import PdfExtractor


def _make_text_pdf(text: str = "Artículo 1.- Contenido del artículo primero.", pages: int = 1) -> bytes:
    """Create a simple text PDF with PyMuPDF."""
    doc = pymupdf.open()
    for i in range(pages):
        page = doc.new_page()
        page.insert_text((72, 72), f"{text}\nPágina {i + 1}", fontsize=12)
    data = doc.tobytes()
    doc.close()
    return data


def _make_image_only_pdf() -> bytes:
    """Create a PDF with only an image (no text layer) — simulates scanned PDF."""
    doc = pymupdf.open()
    page = doc.new_page()
    # Create a small pixmap and insert it as an image
    pix = pymupdf.Pixmap(pymupdf.csRGB, pymupdf.IRect(0, 0, 100, 100), 1)
    pix.set_rect(pix.irect, (255, 0, 0, 255))  # red square (RGBA for alpha channel)
    page.insert_image(pymupdf.Rect(72, 72, 200, 200), pixmap=pix)
    data = doc.tobytes()
    doc.close()
    return data


class TestClassifyDocument:
    """Test document classification from raw bytes."""

    def test_empty_bytes(self):
        result = classify_document(b"")
        assert result.document_type == DocumentType.EMPTY_RESPONSE
        assert result.total_text_chars == 0

    def test_small_bytes(self):
        result = classify_document(b"hello")
        assert result.document_type == DocumentType.EMPTY_RESPONSE
        assert "too small" in result.detail

    def test_html_response_by_content(self):
        html = b"<!DOCTYPE html><html><body><h1>404 Not Found</h1></body></html>"
        result = classify_document(html)
        assert result.document_type == DocumentType.HTML_RESPONSE
        assert "HTML" in result.detail

    def test_html_response_by_content_type(self):
        data = b"x" * 100  # arbitrary bytes
        result = classify_document(data, content_type="text/html; charset=utf-8")
        assert result.document_type == DocumentType.HTML_RESPONSE
        assert "Content-Type" in result.detail

    def test_html_lowercase_tag(self):
        html = b"<html><head><title>Error</title></head><body>Server error</body></html>"
        result = classify_document(html)
        assert result.document_type == DocumentType.HTML_RESPONSE

    def test_unknown_format(self):
        data = b"This is some random text content that is not a PDF or HTML" * 5
        result = classify_document(data)
        assert result.document_type == DocumentType.UNKNOWN
        assert "no PDF magic" in result.detail

    def test_text_pdf(self):
        pdf_bytes = _make_text_pdf("Artículo 1.- Este es el contenido.", pages=3)
        result = classify_document(pdf_bytes)
        assert result.document_type == DocumentType.TEXT_PDF
        assert result.page_count == 3
        assert result.text_pages > 0
        assert result.total_text_chars > 0

    def test_scanned_pdf(self):
        pdf_bytes = _make_image_only_pdf()
        result = classify_document(pdf_bytes)
        assert result.document_type == DocumentType.SCANNED_PDF
        assert result.image_only_pages > 0
        assert result.text_pages == 0

    def test_corrupt_pdf(self):
        # Valid PDF magic but corrupted content
        data = b"%PDF-1.4 corrupted garbage data here" + b"\x00" * 100
        result = classify_document(data)
        assert result.document_type == DocumentType.CORRUPT_PDF
        assert "PyMuPDF failed" in result.detail

    def test_is_extractable(self):
        assert ClassificationResult(document_type=DocumentType.TEXT_PDF).is_extractable
        assert ClassificationResult(document_type=DocumentType.SCANNED_PDF).is_extractable
        assert not ClassificationResult(document_type=DocumentType.HTML_RESPONSE).is_extractable
        assert not ClassificationResult(document_type=DocumentType.CORRUPT_PDF).is_extractable
        assert not ClassificationResult(document_type=DocumentType.EMPTY_RESPONSE).is_extractable

    def test_to_dict(self):
        result = ClassificationResult(
            document_type=DocumentType.TEXT_PDF,
            page_count=5,
            text_pages=5,
            image_only_pages=0,
            total_text_chars=10000,
            detail="Text PDF: 5 pages",
        )
        d = result.to_dict()
        assert d["document_type"] == "TEXT_PDF"
        assert d["page_count"] == 5
        assert d["total_text_chars"] == 10000


class TestCheckTesseractAvailable:
    """Test tesseract availability check."""

    def test_returns_bool(self):
        result = check_tesseract_available()
        assert isinstance(result, bool)


class TestClassifyAndExtract:
    """Integration tests for classify_and_extract on PdfExtractor."""

    def test_text_pdf_extracts_articles(self):
        extractor = PdfExtractor()
        pdf_bytes = _make_text_pdf("Artículo 1.- Contenido del artículo primero.")
        classification, articles = extractor.classify_and_extract(pdf_bytes)
        assert classification.document_type == DocumentType.TEXT_PDF
        # May or may not find articles depending on exact text format
        assert isinstance(articles, list)

    def test_html_returns_empty(self):
        extractor = PdfExtractor()
        html = b"<!DOCTYPE html><html><body>Error 503</body></html>"
        classification, articles = extractor.classify_and_extract(html)
        assert classification.document_type == DocumentType.HTML_RESPONSE
        assert articles == []

    def test_empty_returns_empty(self):
        extractor = PdfExtractor()
        classification, articles = extractor.classify_and_extract(b"")
        assert classification.document_type == DocumentType.EMPTY_RESPONSE
        assert articles == []

    def test_corrupt_returns_empty(self):
        extractor = PdfExtractor()
        data = b"%PDF-1.4 broken" + b"\x00" * 100
        classification, articles = extractor.classify_and_extract(data)
        assert classification.document_type == DocumentType.CORRUPT_PDF
        assert articles == []

    def test_content_type_html(self):
        extractor = PdfExtractor()
        # Use enough bytes to pass the 16-byte empty check
        data = b"some bytes that are long enough to not be empty"
        classification, articles = extractor.classify_and_extract(
            data, content_type="text/html"
        )
        assert classification.document_type == DocumentType.HTML_RESPONSE
        assert articles == []
