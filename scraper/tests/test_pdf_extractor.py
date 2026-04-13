"""Tests for PdfExtractor — offline, no network."""

import pymupdf
import pytest

from src.parsers.pdf_extractor import PdfExtractor, ExtractedArticle
from src.parsers.pdf_cleaner import (
    clean_pdf_text,
    merge_hyphenated_words,
    strip_page_artifacts,
    strip_repeated_headers,
)


def make_pdf(text: str) -> bytes:
    """Create a minimal PDF with the given text content."""
    doc = pymupdf.open()
    # Split text into "pages" at PAGE_BREAK markers
    pages = text.split("---PAGE_BREAK---")
    for page_text in pages:
        page = doc.new_page(width=612, height=792)
        page.insert_text((72, 72), page_text.strip(), fontsize=10)
    pdf_bytes = doc.tobytes()
    doc.close()
    return pdf_bytes


SAMPLE_LAW_TEXT = """
LIBRO PRIMERO
DISPOSICIONES GENERALES

TÍTULO PRIMERO
APLICACIÓN DE LA LEY

CAPÍTULO I
PRINCIPIOS GENERALES

Artículo 1.- La presente ley es de observancia general en todo el Estado de Baja California.

Artículo 2.- Las normas del presente código se aplicarán conforme a lo dispuesto en el artículo anterior.

CAPÍTULO II
COMPETENCIA

Artículo 3.- Son autoridades competentes para aplicar esta ley:
I. Los jueces de primera instancia;
II. Los tribunales de apelación.

Artículo 3 Bis.- Cuando las circunstancias así lo requieran, los jueces podrán actuar de oficio.

TÍTULO SEGUNDO
DE LAS PENAS

CAPÍTULO I
PENAS EN GENERAL

Artículo 4.- Las penas se aplicarán conforme a las disposiciones de este código.

TRANSITORIOS

PRIMERO.- El presente decreto entrará en vigor al día siguiente de su publicación.

SEGUNDO.- Se derogan todas las disposiciones que se opongan al presente decreto.
"""

SAMPLE_FEDERAL_TEXT = """
LIBRO PRIMERO
PARTE GENERAL

TÍTULO PRIMERO
RESPONSABILIDAD PENAL

CAPÍTULO I
REGLAS GENERALES

Artículo 1o.- Este Código se aplicará en toda la República para los delitos del orden federal.

Artículo 2o.- Se aplicará asimismo, por los delitos del orden común cometidos en el extranjero.

Artículo 3o. Bis.- Las disposiciones del presente artículo se aplicarán sin perjuicio de lo establecido en los tratados internacionales.
"""


@pytest.fixture
def extractor():
    return PdfExtractor()


@pytest.fixture
def sample_pdf():
    return make_pdf(SAMPLE_LAW_TEXT)


@pytest.fixture
def federal_pdf():
    return make_pdf(SAMPLE_FEDERAL_TEXT)


class TestPdfTextExtraction:
    def test_extract_text_returns_string(self, extractor, sample_pdf):
        text = extractor.extract_text_from_pdf(sample_pdf)
        assert isinstance(text, str)
        assert len(text) > 0
        assert "observancia" in text

    def test_extract_from_empty_pdf(self, extractor):
        doc = pymupdf.open()
        doc.new_page()
        pdf_bytes = doc.tobytes()
        doc.close()
        text = extractor.extract_text_from_pdf(pdf_bytes)
        assert text == ""


class TestPdfCleaner:
    def test_merge_hyphenated_words(self):
        text = "respon-\nsabilidad"
        assert merge_hyphenated_words(text) == "responsabilidad"

    def test_strip_page_artifacts(self):
        text = "Artículo 1.- Texto.\n5 de 100\nArtículo 2.- Más texto."
        cleaned = strip_page_artifacts(text)
        assert "5 de 100" not in cleaned
        assert "Artículo 1" in cleaned

    def test_strip_repeated_headers(self):
        lines = ["CÓDIGO PENAL FEDERAL"] * 5 + ["Artículo 1.- Texto."]
        text = "\n".join(lines)
        cleaned = strip_repeated_headers(text, min_occurrences=3)
        assert "CÓDIGO PENAL FEDERAL" not in cleaned
        assert "Artículo 1" in cleaned

    def test_clean_pdf_text_full_pipeline(self):
        # Header appears 6 times (above threshold of 5) to trigger removal
        text = "Header\nHeader\nHeader\nHeader\nHeader\nHeader\nrespon-\nsabilidad\n\n\n\nTexto"
        cleaned = clean_pdf_text(text)
        assert "responsabilidad" in cleaned
        assert "Header" not in cleaned


class TestArticleSplitting:
    def test_extracts_articles(self, extractor):
        articles = extractor.extract_articles(SAMPLE_LAW_TEXT)
        # Should find articles 1, 2, 3, 3 bis, 4, plus 2 transitorios
        article_nums = [a.article_num for a in articles]
        assert "1" in article_nums
        assert "2" in article_nums
        assert "3" in article_nums
        assert "3 bis" in article_nums
        assert "4" in article_nums

    def test_article_content_no_prefix(self, extractor):
        articles = extractor.extract_articles(SAMPLE_LAW_TEXT)
        art1 = next(a for a in articles if a.article_num == "1")
        # Content should not start with "Artículo 1.-"
        assert not art1.content.startswith("Artículo")
        assert "observancia" in art1.content

    def test_hierarchy_tracking(self, extractor):
        articles = extractor.extract_articles(SAMPLE_LAW_TEXT)
        art1 = next(a for a in articles if a.article_num == "1")
        assert "Primero" in art1.hierarchy.book or "PRIMERO" in art1.hierarchy.book
        assert art1.hierarchy.chapter.startswith("Capítulo")

        art4 = next(a for a in articles if a.article_num == "4")
        assert "Segundo" in art4.hierarchy.title or "SEGUNDO" in art4.hierarchy.title

    def test_federal_ordinal_format(self, extractor):
        articles = extractor.extract_articles(SAMPLE_FEDERAL_TEXT)
        article_nums = [a.article_num for a in articles]
        assert "1" in article_nums  # "1o" normalized to "1"
        assert "2" in article_nums  # "2o" normalized to "2"
        assert "3 bis" in article_nums  # "3o. Bis" normalized to "3 bis"

    def test_derogated_article(self, extractor):
        text = """
Artículo 1.- Texto del artículo uno.

Artículo 2.- (DEROGADO).

Artículo 3.- Texto del artículo tres.
"""
        articles = extractor.extract_articles(text)
        nums = [a.article_num for a in articles]
        assert "2" in nums
        art2 = next(a for a in articles if a.article_num == "2")
        assert "DEROGADO" in art2.content


class TestTransitorios:
    def test_transitorios_extracted(self, extractor):
        articles = extractor.extract_articles(SAMPLE_LAW_TEXT)
        trans = [a for a in articles if "TRANSITORIO" in a.article_num]
        assert len(trans) >= 2
        assert trans[0].article_num == "TRANSITORIO 1"
        assert trans[1].article_num == "TRANSITORIO 2"

    def test_transitorio_content(self, extractor):
        articles = extractor.extract_articles(SAMPLE_LAW_TEXT)
        trans1 = next(a for a in articles if a.article_num == "TRANSITORIO 1")
        assert "entrará en vigor" in trans1.content


class TestFullPdfExtraction:
    def test_extract_from_pdf(self, extractor, sample_pdf):
        articles = extractor.extract_from_pdf(sample_pdf)
        assert len(articles) >= 4  # At least articles 1-4

    def test_empty_pdf_returns_empty(self, extractor):
        doc = pymupdf.open()
        doc.new_page()
        pdf_bytes = doc.tobytes()
        doc.close()
        articles = extractor.extract_from_pdf(pdf_bytes)
        assert articles == []
