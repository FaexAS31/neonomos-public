"""Tests for the data quality validation module."""

import pytest

from src.models.article import ParsedArticle
from src.pipeline.quality import validate_articles, QualityReport

NORMAL_CONTENT = (
    "El presente articulo establece las disposiciones generales "
    "aplicables a la materia regulada por esta ley."
)


def _article(
    num: str = "1",
    content: str = NORMAL_CONTENT,
    hierarchy: str = "Libro I/Titulo I/Capitulo I/Art. 1",
    code_id: str = "test_code",
) -> ParsedArticle:
    return ParsedArticle(
        code_id=code_id,
        book="Libro I",
        title="Titulo I",
        chapter="Capitulo I",
        article_num=num,
        content=content,
        hierarchy_path=hierarchy,
    )


class TestValidateArticles:
    def test_all_good(self):
        articles = [_article(num=str(i)) for i in range(1, 11)]
        report = validate_articles("test", articles)
        assert report.total_articles == 10
        assert report.score == 100.0
        assert not report.has_warnings

    def test_empty_content(self):
        articles = [_article(), _article(num="2", content="")]
        report = validate_articles("test", articles)
        assert report.empty_content == 1
        assert report.has_warnings

    def test_short_derogated_no_warning(self):
        articles = [
            _article(),
            _article(num="2", content="(Se deroga)."),
            _article(num="3", content="Derogado"),
            _article(num="4", content="Abrogado por decreto"),
        ]
        report = validate_articles("test", articles)
        assert report.short_content == 3
        assert report.short_non_derogated == 0
        assert not report.has_warnings

    def test_short_non_derogated_warns(self):
        articles = [
            _article(),
            _article(num="2", content="XYZ"),
        ]
        report = validate_articles("test", articles)
        assert report.short_non_derogated == 1
        assert report.has_warnings

    def test_encoding_issues(self):
        articles = [
            _article(content="El art\u00c3\u00adculo establece que las disposiciones generales aplicables seran observadas"),
            _article(num="2"),
        ]
        report = validate_articles("test", articles)
        assert report.encoding_issues == 1
        assert report.has_warnings

    def test_empty_hierarchy(self):
        # ParsedArticle auto-generates hierarchy_path from book/title/chapter,
        # so we must also blank those out to get a truly empty hierarchy
        a1 = ParsedArticle(
            code_id="test_code",
            book="",
            title="",
            chapter="",
            article_num="1",
            content=NORMAL_CONTENT,
            hierarchy_path=" ",  # whitespace-only
        )
        articles = [a1, _article(num="2")]
        report = validate_articles("test", articles)
        assert report.empty_hierarchy == 1

    def test_duplicate_article_nums(self):
        articles = [_article(num="5"), _article(num="5")]
        report = validate_articles("test", articles)
        assert report.duplicate_article_nums == ["5"]
        assert report.has_warnings

    def test_score_penalizes_issues(self):
        articles = [_article(num=str(i)) for i in range(1, 11)]
        articles[0] = _article(num="1", content="")
        articles[1] = _article(num="2", content="")
        articles[2] = _article(
            num="3",
            content="La ense\u00c3\u00b1anza del art\u00c3\u00adculo establece las disposiciones generales aplicables",
        )
        report = validate_articles("test", articles)
        assert report.score < 100.0
        assert report.score > 0.0

    def test_zero_articles(self):
        report = validate_articles("empty", [])
        assert report.total_articles == 0
        assert report.score == 0.0

    def test_content_hash_auto_generated(self):
        """ParsedArticle auto-generates content_hash, so missing_content_hash should be 0."""
        articles = [_article()]
        report = validate_articles("test", articles)
        assert report.missing_content_hash == 0


class TestQualityReport:
    def test_has_warnings_false_when_clean(self):
        r = QualityReport(code_id="x", total_articles=10)
        assert not r.has_warnings

    def test_has_warnings_true_on_empty(self):
        r = QualityReport(code_id="x", total_articles=10, empty_content=1)
        assert r.has_warnings

    def test_has_warnings_true_on_duplicates(self):
        r = QualityReport(
            code_id="x", total_articles=10, duplicate_article_nums=["1"]
        )
        assert r.has_warnings
