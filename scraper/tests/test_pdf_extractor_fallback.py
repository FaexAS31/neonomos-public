"""Tests for PdfExtractor fallback section-based ingestion.

Validates that gazette-style PDFs (no Artículo patterns) produce SEC-N sections
instead of returning an empty list.
"""

import pytest

from src.parsers.pdf_extractor import PdfExtractor, ExtractedArticle


@pytest.fixture
def extractor():
    return PdfExtractor()


class TestIsHeading:
    """Test the heading detection heuristic."""

    def test_uppercase_heading(self, extractor):
        assert extractor._is_heading("DISPOSICIONES GENERALES DEL REGLAMENTO")

    def test_short_line_not_heading(self, extractor):
        assert not extractor._is_heading("CORTO")

    def test_mixed_case_not_heading(self, extractor):
        assert not extractor._is_heading("Este es un párrafo normal de texto legal")

    def test_numbers_ignored_in_ratio(self, extractor):
        assert extractor._is_heading("CAPITULO 123 DEL TITULO")

    def test_empty_line(self, extractor):
        assert not extractor._is_heading("")

    def test_borderline_ten_chars(self, extractor):
        assert extractor._is_heading("ABCDEFGHIJ")  # exactly 10 chars, all upper

    def test_nine_chars_too_short(self, extractor):
        assert not extractor._is_heading("ABCDEFGHI")  # 9 chars


class TestSplitByHeadings:
    """Test tier 1: uppercase heading splitting."""

    def test_basic_heading_split(self, extractor):
        text = (
            "DISPOSICIONES GENERALES\n"
            "Los contribuyentes deben registrar sus actividades.\n"
            "El plazo es de 30 días.\n"
            "OBLIGACIONES FISCALES\n"
            "Se deberá presentar declaración anual.\n"
        )
        sections = extractor._split_by_headings(text)
        assert len(sections) == 2
        assert sections[0][0] == "DISPOSICIONES GENERALES"
        assert "contribuyentes" in sections[0][1]
        assert sections[1][0] == "OBLIGACIONES FISCALES"
        assert "declaración" in sections[1][1]

    def test_content_before_first_heading(self, extractor):
        text = (
            "Texto introductorio del documento.\n"
            "CAPITULO PRIMERO GENERALES\n"
            "Contenido del capítulo.\n"
        )
        sections = extractor._split_by_headings(text)
        assert len(sections) == 2
        assert sections[0][0] == "Sección inicial"
        assert "introductorio" in sections[0][1]

    def test_no_headings_returns_empty_or_single(self, extractor):
        text = "Solo texto normal sin encabezados en mayúsculas.\nOtra línea."
        sections = extractor._split_by_headings(text)
        # Should return 1 section under "Sección inicial"
        assert len(sections) == 1
        assert sections[0][0] == "Sección inicial"


class TestSplitByChunks:
    """Test tier 3: character-based chunking."""

    def test_basic_chunking(self, extractor):
        # Create text with multiple paragraphs
        paras = [f"Párrafo número {i}. " * 20 for i in range(10)]
        text = "\n\n".join(paras)
        sections = extractor._split_by_chunks(text, chunk_size=500)
        assert len(sections) > 1
        # All sections should have SEC-style headings
        for heading, content in sections:
            assert heading.startswith("Sección")
            assert len(content) > 0

    def test_short_text_single_chunk(self, extractor):
        text = "Un texto corto.\n\nOtro párrafo."
        sections = extractor._split_by_chunks(text, chunk_size=2000)
        assert len(sections) == 1

    def test_empty_text(self, extractor):
        sections = extractor._split_by_chunks("", chunk_size=2000)
        assert len(sections) == 0


class TestSectionsToArticles:
    """Test conversion of sections to ExtractedArticle objects."""

    def test_basic_conversion(self, extractor):
        sections = [
            ("TITULO PRIMERO", "Contenido del título primero."),
            ("TITULO SEGUNDO", "Contenido del título segundo."),
        ]
        articles = extractor._sections_to_articles(sections)
        assert len(articles) == 2
        assert articles[0].article_num == "SEC-1"
        assert articles[1].article_num == "SEC-2"
        assert articles[0].content == "Contenido del título primero."
        assert articles[0].hierarchy.book == "TITULO PRIMERO"

    def test_empty_content_skipped(self, extractor):
        sections = [
            ("HEAD1", "Contenido real."),
            ("HEAD2", ""),
            ("HEAD3", "   "),
            ("HEAD4", "Más contenido."),
        ]
        articles = extractor._sections_to_articles(sections)
        assert len(articles) == 2
        assert articles[0].article_num == "SEC-1"
        assert articles[1].article_num == "SEC-2"


class TestExtractSectionsFallback:
    """Integration tests for the full fallback pipeline."""

    def test_heading_based_fallback(self, extractor):
        text = (
            "GOBIERNO DEL ESTADO DE BAJA CALIFORNIA\n"
            "Periódico Oficial del Estado de Baja California.\n"
            "Publicado el 15 de marzo de 2026.\n"
            "\n"
            "DISPOSICIONES GENERALES DEL REGLAMENTO\n"
            "Los servidores públicos del Estado deberán cumplir con las disposiciones "
            "establecidas en el presente reglamento. El plazo para su cumplimiento "
            "será de treinta días naturales a partir de su publicación.\n"
            "\n"
            "OBLIGACIONES DE LOS SERVIDORES PUBLICOS\n"
            "Los servidores públicos están obligados a presentar su declaración "
            "patrimonial en los términos que establece la ley.\n"
        )
        page_texts = [(1, text)]
        articles = extractor.extract_sections_fallback(text, page_texts)
        assert len(articles) >= 2
        assert all(a.article_num.startswith("SEC-") for a in articles)
        assert articles[0].content  # has content

    def test_chunk_fallback_for_long_text(self, extractor):
        # Text with no headings and no page breaks — should use chunks
        text = "\n\n".join(
            [f"Párrafo {i}. " * 30 for i in range(20)]
        )
        page_texts = [(1, text)]
        articles = extractor.extract_sections_fallback(text, page_texts)
        assert len(articles) >= 2
        assert all(a.article_num.startswith("SEC-") for a in articles)

    def test_empty_text_returns_empty(self, extractor):
        articles = extractor.extract_sections_fallback("", [])
        assert articles == []

    def test_whitespace_only_returns_empty(self, extractor):
        articles = extractor.extract_sections_fallback("   \n\n  ", [])
        assert articles == []


class TestExtractFromPdfFallback:
    """Test that extract_from_pdf triggers fallback when no articles found."""

    def test_fallback_is_triggered(self, extractor, monkeypatch):
        """When extract_articles returns empty but text exists, fallback runs."""
        # Mock extract_articles to return empty
        monkeypatch.setattr(extractor, "extract_articles", lambda text: [])

        # Mock extract_text_with_pages to return some text
        monkeypatch.setattr(
            extractor,
            "extract_text_with_pages",
            lambda pdf_bytes: [(1, "CAPITULO PRIMERO GENERALES\nContenido del capítulo.")],
        )

        # extract_from_pdf should fall back to sections
        articles = extractor.extract_from_pdf(b"fake-pdf")
        # Fallback might produce 1 section (only 1 heading, so goes to chunks)
        assert len(articles) >= 1
        assert all(a.article_num.startswith("SEC-") for a in articles)

    def test_no_fallback_when_articles_found(self, extractor, monkeypatch):
        """When extract_articles finds articles, no fallback needed."""
        from src.parsers.hierarchy import HierarchyState

        real_article = ExtractedArticle(
            article_num="1",
            content="Contenido del artículo 1.",
            hierarchy=HierarchyState(),
        )
        monkeypatch.setattr(extractor, "extract_articles", lambda text: [real_article])
        monkeypatch.setattr(
            extractor,
            "extract_text_with_pages",
            lambda pdf_bytes: [(1, "Artículo 1.- Contenido del artículo 1.")],
        )

        articles = extractor.extract_from_pdf(b"fake-pdf")
        assert len(articles) == 1
        assert articles[0].article_num == "1"  # Not SEC-N

    def test_no_fallback_when_text_empty(self, extractor, monkeypatch):
        """When both articles and text are empty, no fallback (let RuntimeError happen upstream)."""
        monkeypatch.setattr(extractor, "extract_articles", lambda text: [])
        monkeypatch.setattr(
            extractor,
            "extract_text_with_pages",
            lambda pdf_bytes: [],
        )

        articles = extractor.extract_from_pdf(b"fake-pdf")
        assert articles == []
