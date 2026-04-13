"""Tests for the leyes-mx.com scraper using offline fixtures."""

import re

from bs4 import BeautifulSoup

from src.models.article import RawArticle
from src.parsers.hierarchy import HierarchyMapping, HierarchyRange
from src.pipeline.transformer import ArticleTransformer


def test_transform_article(sample_article_html, penal_bc_config):
    """Test article transformation from HTML."""
    raw = RawArticle(
        url="https://leyes-mx.com/codigo_penal_baja_california/1.htm",
        html=sample_article_html,
        article_num_hint="1",
    )

    mapping = HierarchyMapping(
        code_id="penal_bc",
        ranges=[
            HierarchyRange(
                start=1,
                end=12,
                book="Libro Primero",
                title="Título I",
                chapter="Capítulo I",
            ),
        ],
    )

    transformer = ArticleTransformer(hierarchy_mapping=mapping)
    parsed = transformer.transform(raw, penal_bc_config)

    assert parsed.article_num == "1"
    assert parsed.code_id == "penal_bc"
    assert parsed.book == "Libro Primero"
    assert parsed.title == "Título I"
    assert parsed.chapter == "Capítulo I"
    assert "sancionado" in parsed.content
    assert parsed.hierarchy_path == "Libro Primero/Título I/Capítulo I/Art. 1"
    assert parsed.content_hash  # Should be computed


def test_toc_parsing(sample_toc_html, penal_bc_config):
    """Test extraction of article links from TOC HTML."""
    from src.scrapers.leyes_mx import ARTICLE_NUM_RE

    soup = BeautifulSoup(sample_toc_html, "lxml")

    base_path = penal_bc_config.base_url.rsplit("/", 1)[-1]
    links = []
    for a_tag in soup.select("ul li a"):
        href = a_tag.get("href", "")
        if f"/{base_path}/" not in href:
            continue

        text = a_tag.get_text(strip=True)
        match = ARTICLE_NUM_RE.search(text)
        if match:
            links.append(match.group(1).strip())

    assert len(links) == 4
    assert links[0] == "1"
    assert links[1] == "2"
    assert links[3] == "320 bis"


def test_toc_parsing_ordinal():
    """Test TOC regex handles federal ordinal format (1o., 3o. Bis)."""
    from src.scrapers.leyes_mx import ARTICLE_NUM_RE
    from src.parsers.article import normalize_article_num

    cases = [
        # (text, expected_normalized_output)
        ("Artículo 1o. La presente Ley es de observancia general", "1"),
        ("Artículo 3o. Bis. Para efectos de esta Ley se entiende por", "3 bis"),
        ("Artículo 6 bis. Los comerciantes deberán realizar", "6 bis"),
        ("Artículo 320 bis. Algo aquí", "320 bis"),
        ("Artículo 1. Principio de legalidad", "1"),
        ("Artículo 135 bis 1. Texto", "135 bis 1"),
    ]
    for text, expected_normalized in cases:
        match = ARTICLE_NUM_RE.search(text)
        assert match is not None, f"Failed to match: {text}"
        captured = match.group(1).strip()
        normalized = normalize_article_num(captured)
        assert normalized == expected_normalized, (
            f"For '{text}': captured='{captured}', normalized='{normalized}', "
            f"expected='{expected_normalized}'"
        )
