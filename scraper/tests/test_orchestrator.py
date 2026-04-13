"""Tests for pipeline/orchestrator.py — ScrapePipeline.

Mocks all external dependencies (scrapers, loader, embeddings) to test
the orchestration logic: pipeline flow, safety checks, dry run, source
document storage, error handling, and cross-reference extraction.
"""

from contextlib import asynccontextmanager
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from src.config.codes import CodeConfig
from src.models.article import ParsedArticle, RawArticle
from src.models.diff import ArticleDiff, ChangeType
from src.pipeline.loader import UpsertStats
from src.pipeline.orchestrator import ScrapePipeline
from src.pipeline.quality import QualityReport


# ── Helpers ──────────────────────────────────────────────────────────


def _code_config(
    source: str = "leyes_mx",
    expected: int = 0,
    pdf_url: str = "",
) -> CodeConfig:
    return CodeConfig(
        code_id="penal_bc",
        name="Código Penal BC",
        jurisdiction="bc",
        code_type="penal",
        source=source,
        base_url="https://example.com",
        toc_url="https://example.com/toc",
        article_url_template="https://example.com/{num}",
        expected_articles=expected,
        pdf_url=pdf_url,
    )


def _parsed_article(num: str = "1", content: str = "Test content") -> ParsedArticle:
    return ParsedArticle(
        code_id="penal_bc",
        book="Libro I",
        title="Título I",
        chapter="Capítulo I",
        article_num=num,
        content=content,
        source_url="https://example.com/1",
    )


def _raw_article(num: str = "1", source_type: str = "html") -> RawArticle:
    return RawArticle(
        url=f"https://example.com/{num}",
        html=f"<p>Artículo {num}. Test content</p>",
        article_num_hint=num,
        source_type=source_type,
    )


async def _async_gen(*items):
    """Create an async generator from items."""
    for item in items:
        yield item


def _make_pipeline():
    """Create a pipeline with fully mocked internals."""
    with patch.object(ScrapePipeline, "__init__", lambda self, settings: None):
        pipeline = ScrapePipeline.__new__(ScrapePipeline)

    pipeline.settings = MagicMock()
    pipeline.settings.database_url = "postgresql://test"
    pipeline.settings.openai_api_key = None
    pipeline.diff_engine = MagicMock()
    pipeline.embedding_client = None
    pipeline.loader = MagicMock()

    # Default loader mock returns
    conn = AsyncMock()
    conn.execute = AsyncMock()
    conn.commit = AsyncMock()
    conn.rollback = AsyncMock()

    # Mock cursor for follower-check query (returns no followers by default)
    notif_cur = AsyncMock()
    notif_cur.execute = AsyncMock()
    notif_cur.fetchone = AsyncMock(return_value=(False,))

    @asynccontextmanager
    async def mock_cursor():
        yield notif_cur

    conn.cursor = mock_cursor
    conn._notif_cur = notif_cur  # exposed for tests that need to set followers

    @asynccontextmanager
    async def mock_connect():
        yield conn

    pipeline.loader.connect = mock_connect
    pipeline.loader.ensure_legal_code = AsyncMock()
    pipeline.loader.create_scrape_run = AsyncMock(return_value="run-1")
    pipeline.loader.get_existing_hashes = AsyncMock(return_value={})
    pipeline.loader.upsert_articles = AsyncMock(
        return_value=UpsertStats(articles_found=1, articles_inserted=1)
    )
    pipeline.loader.upsert_relations = AsyncMock(return_value=0)
    pipeline.loader.complete_scrape_run = AsyncMock()
    pipeline.loader.update_legal_code_stats = AsyncMock()
    pipeline.loader.fail_scrape_run = AsyncMock()
    pipeline.loader.store_source_document = AsyncMock(return_value="doc-1")
    pipeline.loader.store_scrape_metadata = AsyncMock()
    pipeline.loader.set_legal_code_metadata = AsyncMock()
    pipeline.loader.store_notification_failure = AsyncMock()

    # Default scraper mock
    scraper = MagicMock()
    scraper.scrape_all = MagicMock(
        return_value=_async_gen(_raw_article("1"))
    )
    pipeline.scraper_registry = {"leyes_mx": scraper, "congreso_bc": scraper, "diputados": scraper}

    # Default diff engine: mark all as ADDED
    pipeline.diff_engine.compute_diffs = MagicMock(
        return_value=[ArticleDiff(article_num="1", code_id="penal_bc", change_type=ChangeType.ADDED)]
    )
    pipeline.diff_engine.summary = MagicMock(return_value={"added": 1})

    return pipeline, scraper, conn


# ── Pipeline.run — basic flow ────────────────────────────────────────


class TestPipelineRun:
    @pytest.mark.asyncio
    @patch("src.pipeline.orchestrator.validate_articles")
    @patch("src.pipeline.orchestrator.ArticleTransformer")
    @patch("src.pipeline.orchestrator.extract_cross_references", return_value=[])
    @patch("src.pipeline.orchestrator.generate_reform_notifications", new_callable=AsyncMock, return_value=0)
    async def test_full_pipeline_flow(self, mock_notif, mock_xref, mock_transformer, mock_validate):
        mock_validate.return_value = QualityReport(code_id="penal_bc", total_articles=10)
        mock_transformer.return_value.transform.return_value = _parsed_article("1")

        pipeline, scraper, conn = _make_pipeline()
        config = _code_config()

        stats = await pipeline.run(config)

        assert stats.articles_inserted == 1
        pipeline.loader.ensure_legal_code.assert_called_once()
        pipeline.loader.create_scrape_run.assert_called_once()
        pipeline.loader.upsert_articles.assert_called_once()
        pipeline.loader.complete_scrape_run.assert_called_once()
        pipeline.loader.update_legal_code_stats.assert_called_once()

    @pytest.mark.asyncio
    @patch("src.pipeline.orchestrator.validate_articles")
    @patch("src.pipeline.orchestrator.ArticleTransformer")
    @patch("src.pipeline.orchestrator.extract_cross_references", return_value=[])
    @patch("src.pipeline.orchestrator.generate_reform_notifications", new_callable=AsyncMock, return_value=0)
    async def test_returns_upsert_stats(self, mock_notif, mock_xref, mock_transformer, mock_validate):
        mock_validate.return_value = QualityReport(code_id="penal_bc", total_articles=10)
        mock_transformer.return_value.transform.return_value = _parsed_article("1")

        pipeline, _, _ = _make_pipeline()
        pipeline.loader.upsert_articles = AsyncMock(
            return_value=UpsertStats(articles_found=5, articles_inserted=2, articles_updated=1, articles_unchanged=2)
        )

        stats = await pipeline.run(_code_config())

        assert stats.articles_found == 5
        assert stats.articles_inserted == 2
        assert stats.articles_updated == 1


# ── Zero article safety check ───────────────────────────────────────


class TestZeroArticleSafety:
    @pytest.mark.asyncio
    @patch("src.pipeline.orchestrator.ArticleTransformer")
    async def test_raises_on_zero_articles(self, mock_transformer):
        pipeline, scraper, _ = _make_pipeline()
        scraper.scrape_all = MagicMock(return_value=_async_gen())  # Empty

        with pytest.raises(RuntimeError, match="0 articles"):
            await pipeline.run(_code_config())

    @pytest.mark.asyncio
    @patch("src.pipeline.orchestrator.ArticleTransformer")
    async def test_does_not_call_loader_on_zero(self, mock_transformer):
        pipeline, scraper, _ = _make_pipeline()
        scraper.scrape_all = MagicMock(return_value=_async_gen())

        with pytest.raises(RuntimeError):
            await pipeline.run(_code_config())

        pipeline.loader.upsert_articles.assert_not_called()


# ── Dry run ──────────────────────────────────────────────────────────


class TestDryRun:
    @pytest.mark.asyncio
    @patch("src.pipeline.orchestrator.validate_articles")
    @patch("src.pipeline.orchestrator.ArticleTransformer")
    async def test_dry_run_skips_db(self, mock_transformer, mock_validate):
        mock_validate.return_value = QualityReport(code_id="penal_bc", total_articles=10)
        mock_transformer.return_value.transform.return_value = _parsed_article("1")

        pipeline, _, _ = _make_pipeline()

        stats = await pipeline.run(_code_config(), dry_run=True)

        assert stats.articles_found == 1
        pipeline.loader.upsert_articles.assert_not_called()
        pipeline.loader.ensure_legal_code.assert_not_called()

    @pytest.mark.asyncio
    @patch("src.pipeline.orchestrator.validate_articles")
    @patch("src.pipeline.orchestrator.ArticleTransformer")
    async def test_dry_run_still_validates_quality(self, mock_transformer, mock_validate):
        mock_validate.return_value = QualityReport(code_id="penal_bc", total_articles=10)
        mock_transformer.return_value.transform.return_value = _parsed_article("1")

        pipeline, _, _ = _make_pipeline()

        await pipeline.run(_code_config(), dry_run=True)

        mock_validate.assert_called_once()


# ── Source document storage ──────────────────────────────────────────


class TestSourceDocumentStorage:
    @pytest.mark.asyncio
    @patch("src.pipeline.orchestrator.validate_articles")
    @patch("src.pipeline.orchestrator.ArticleTransformer")
    @patch("src.pipeline.orchestrator.extract_cross_references", return_value=[])
    @patch("src.pipeline.orchestrator.generate_reform_notifications", new_callable=AsyncMock, return_value=0)
    async def test_stores_pdf_source(self, mock_notif, mock_xref, mock_transformer, mock_validate):
        mock_validate.return_value = QualityReport(code_id="penal_bc", total_articles=10)
        mock_transformer.return_value.transform.return_value = _parsed_article("1")

        pipeline, scraper, _ = _make_pipeline()
        scraper.raw_pdf_bytes = b"fake pdf bytes"
        config = _code_config(source="congreso_bc", pdf_url="https://congreso.gob.mx/ley.pdf")

        await pipeline.run(config)

        pipeline.loader.store_source_document.assert_called_once()
        call_kwargs = pipeline.loader.store_source_document.call_args
        assert call_kwargs[1]["source_type"] == "pdf"
        assert call_kwargs[1]["raw_content"] == b"fake pdf bytes"

    @pytest.mark.asyncio
    @patch("src.pipeline.orchestrator.validate_articles")
    @patch("src.pipeline.orchestrator.ArticleTransformer")
    @patch("src.pipeline.orchestrator.extract_cross_references", return_value=[])
    @patch("src.pipeline.orchestrator.generate_reform_notifications", new_callable=AsyncMock, return_value=0)
    async def test_stores_html_source(self, mock_notif, mock_xref, mock_transformer, mock_validate):
        mock_validate.return_value = QualityReport(code_id="penal_bc", total_articles=10)
        mock_transformer.return_value.transform.return_value = _parsed_article("1")

        pipeline, scraper, _ = _make_pipeline()
        # HTML scraper: no raw_pdf_bytes, scraper yields html RawArticles
        if hasattr(scraper, "raw_pdf_bytes"):
            del scraper.raw_pdf_bytes

        await pipeline.run(_code_config())

        pipeline.loader.store_source_document.assert_called_once()
        call_kwargs = pipeline.loader.store_source_document.call_args
        assert call_kwargs[1]["source_type"] == "html"

    @pytest.mark.asyncio
    @patch("src.pipeline.orchestrator.validate_articles")
    @patch("src.pipeline.orchestrator.ArticleTransformer")
    @patch("src.pipeline.orchestrator.extract_cross_references", return_value=[])
    @patch("src.pipeline.orchestrator.generate_reform_notifications", new_callable=AsyncMock, return_value=0)
    async def test_source_doc_id_assigned_to_articles(self, mock_notif, mock_xref, mock_transformer, mock_validate):
        mock_validate.return_value = QualityReport(code_id="penal_bc", total_articles=10)
        parsed = _parsed_article("1")
        mock_transformer.return_value.transform.return_value = parsed

        pipeline, scraper, _ = _make_pipeline()
        scraper.raw_pdf_bytes = b"pdf"
        pipeline.loader.store_source_document = AsyncMock(return_value="doc-uuid-abc")

        await pipeline.run(_code_config(source="congreso_bc", pdf_url="https://example.com/ley.pdf"))

        assert parsed.source_document_id == "doc-uuid-abc"

    @pytest.mark.asyncio
    @patch("src.pipeline.orchestrator.validate_articles")
    @patch("src.pipeline.orchestrator.ArticleTransformer")
    @patch("src.pipeline.orchestrator.extract_cross_references", return_value=[])
    @patch("src.pipeline.orchestrator.generate_reform_notifications", new_callable=AsyncMock, return_value=0)
    async def test_source_storage_failure_does_not_abort(self, mock_notif, mock_xref, mock_transformer, mock_validate):
        """Source document storage failure is non-blocking."""
        mock_validate.return_value = QualityReport(code_id="penal_bc", total_articles=10)
        mock_transformer.return_value.transform.return_value = _parsed_article("1")

        pipeline, scraper, _ = _make_pipeline()
        scraper.raw_pdf_bytes = b"pdf"
        pipeline.loader.store_source_document = AsyncMock(side_effect=Exception("Storage failed"))

        # Should NOT raise — pipeline continues
        stats = await pipeline.run(_code_config(source="congreso_bc", pdf_url="https://example.com/ley.pdf"))

        assert stats.articles_inserted == 1
        pipeline.loader.upsert_articles.assert_called_once()


# ── Error handling ───────────────────────────────────────────────────


class TestPipelineErrors:
    @pytest.mark.asyncio
    @patch("src.pipeline.orchestrator.validate_articles")
    @patch("src.pipeline.orchestrator.ArticleTransformer")
    @patch("src.pipeline.orchestrator.extract_cross_references", return_value=[])
    async def test_marks_run_as_failed(self, mock_xref, mock_transformer, mock_validate):
        mock_validate.return_value = QualityReport(code_id="penal_bc", total_articles=10)
        mock_transformer.return_value.transform.return_value = _parsed_article("1")

        pipeline, _, conn = _make_pipeline()
        pipeline.loader.upsert_articles = AsyncMock(side_effect=Exception("DB down"))

        with pytest.raises(Exception, match="DB down"):
            await pipeline.run(_code_config())

        # Main transaction should be rolled back
        conn.rollback.assert_called_once()
        # fail_scrape_run called via separate connection
        pipeline.loader.fail_scrape_run.assert_called_once()
        args = pipeline.loader.fail_scrape_run.call_args[0]
        assert args[0] == "run-1"
        assert "DB down" in args[1]


# ── Embeddings ───────────────────────────────────────────────────────


class TestEmbeddings:
    @pytest.mark.asyncio
    @patch("src.pipeline.orchestrator.validate_articles")
    @patch("src.pipeline.orchestrator.ArticleTransformer")
    @patch("src.pipeline.orchestrator.extract_cross_references", return_value=[])
    @patch("src.pipeline.orchestrator.generate_reform_notifications", new_callable=AsyncMock, return_value=0)
    async def test_skips_embeddings_without_api_key(self, mock_notif, mock_xref, mock_transformer, mock_validate):
        mock_validate.return_value = QualityReport(code_id="penal_bc", total_articles=10)
        mock_transformer.return_value.transform.return_value = _parsed_article("1")

        pipeline, _, _ = _make_pipeline()
        pipeline.embedding_client = None  # No API key

        stats = await pipeline.run(_code_config())

        assert stats.articles_inserted == 1

    @pytest.mark.asyncio
    @patch("src.pipeline.orchestrator.validate_articles")
    @patch("src.pipeline.orchestrator.ArticleTransformer")
    @patch("src.pipeline.orchestrator.extract_cross_references", return_value=[])
    @patch("src.pipeline.orchestrator.generate_reform_notifications", new_callable=AsyncMock, return_value=0)
    async def test_generates_embeddings_for_changed(self, mock_notif, mock_xref, mock_transformer, mock_validate):
        mock_validate.return_value = QualityReport(code_id="penal_bc", total_articles=10)
        parsed = _parsed_article("1")
        mock_transformer.return_value.transform.return_value = parsed

        pipeline, _, _ = _make_pipeline()
        pipeline.embedding_client = MagicMock()
        pipeline.embedding_client.generate_batch = AsyncMock(return_value=[[0.1, 0.2]])

        await pipeline.run(_code_config())

        pipeline.embedding_client.generate_batch.assert_called_once()
        assert parsed.embedding == [0.1, 0.2]

    @pytest.mark.asyncio
    @patch("src.pipeline.orchestrator.validate_articles")
    @patch("src.pipeline.orchestrator.ArticleTransformer")
    @patch("src.pipeline.orchestrator.extract_cross_references", return_value=[])
    @patch("src.pipeline.orchestrator.generate_reform_notifications", new_callable=AsyncMock, return_value=0)
    async def test_skips_embeddings_for_unchanged(self, mock_notif, mock_xref, mock_transformer, mock_validate):
        mock_validate.return_value = QualityReport(code_id="penal_bc", total_articles=10)
        mock_transformer.return_value.transform.return_value = _parsed_article("1")

        pipeline, _, _ = _make_pipeline()
        pipeline.embedding_client = MagicMock()
        pipeline.embedding_client.generate_batch = AsyncMock()

        # All unchanged
        pipeline.diff_engine.compute_diffs = MagicMock(
            return_value=[ArticleDiff(article_num="1", code_id="penal_bc", change_type=ChangeType.UNCHANGED)]
        )
        pipeline.loader.upsert_articles = AsyncMock(
            return_value=UpsertStats(articles_found=1, articles_unchanged=1)
        )

        await pipeline.run(_code_config())

        pipeline.embedding_client.generate_batch.assert_not_called()


# ── Notifications ────────────────────────────────────────────────────


class TestNotifications:
    @pytest.mark.asyncio
    @patch("src.pipeline.orchestrator.validate_articles")
    @patch("src.pipeline.orchestrator.ArticleTransformer")
    @patch("src.pipeline.orchestrator.extract_cross_references", return_value=[])
    @patch("src.pipeline.orchestrator.generate_reform_notifications", new_callable=AsyncMock, return_value=3)
    async def test_generates_notifications_on_changes(self, mock_notif, mock_xref, mock_transformer, mock_validate):
        mock_validate.return_value = QualityReport(code_id="penal_bc", total_articles=10)
        mock_transformer.return_value.transform.return_value = _parsed_article("1")

        pipeline, _, conn = _make_pipeline()
        # Simulate having followers so notifications are generated
        conn._notif_cur.fetchone = AsyncMock(return_value=(True,))

        await pipeline.run(_code_config())

        mock_notif.assert_called_once()

    @pytest.mark.asyncio
    @patch("src.pipeline.orchestrator.validate_articles")
    @patch("src.pipeline.orchestrator.ArticleTransformer")
    @patch("src.pipeline.orchestrator.extract_cross_references", return_value=[])
    @patch("src.pipeline.orchestrator.generate_reform_notifications", new_callable=AsyncMock, side_effect=Exception("Notif failed"))
    async def test_notification_failure_does_not_abort(self, mock_notif, mock_xref, mock_transformer, mock_validate):
        mock_validate.return_value = QualityReport(code_id="penal_bc", total_articles=10)
        mock_transformer.return_value.transform.return_value = _parsed_article("1")

        pipeline, _, conn = _make_pipeline()
        # Simulate having followers so notification path is triggered
        conn._notif_cur.fetchone = AsyncMock(return_value=(True,))

        # Should not raise
        stats = await pipeline.run(_code_config())
        assert stats.articles_inserted == 1

    @pytest.mark.asyncio
    @patch("src.pipeline.orchestrator.validate_articles")
    @patch("src.pipeline.orchestrator.ArticleTransformer")
    @patch("src.pipeline.orchestrator.extract_cross_references", return_value=[])
    @patch("src.pipeline.orchestrator.generate_reform_notifications", new_callable=AsyncMock, return_value=0)
    async def test_skips_notifications_when_no_changes(self, mock_notif, mock_xref, mock_transformer, mock_validate):
        mock_validate.return_value = QualityReport(code_id="penal_bc", total_articles=10)
        mock_transformer.return_value.transform.return_value = _parsed_article("1")

        pipeline, _, _ = _make_pipeline()
        pipeline.diff_engine.compute_diffs = MagicMock(
            return_value=[ArticleDiff(article_num="1", code_id="penal_bc", change_type=ChangeType.UNCHANGED)]
        )
        pipeline.loader.upsert_articles = AsyncMock(
            return_value=UpsertStats(articles_found=1, articles_unchanged=1)
        )

        await pipeline.run(_code_config())

        mock_notif.assert_not_called()


# ── _load_hierarchy ──────────────────────────────────────────────────


class TestLoadHierarchy:
    def test_pdf_sources_return_none(self):
        pipeline, _, _ = _make_pipeline()
        for source in ("congreso_bc", "diputados", "nom", "tijuana_muni",
                        "mexicali_muni", "ensenada_muni", "tecate_muni",
                        "rosarito_muni", "san_quintin_muni", "san_felipe_muni"):
            config = _code_config(source=source)
            result = pipeline._load_hierarchy(config)
            assert result is None

    def test_nonexistent_hierarchy_file_returns_none(self):
        pipeline, _, _ = _make_pipeline()
        config = _code_config(source="leyes_mx")
        # No hierarchy file exists for this code_id
        result = pipeline._load_hierarchy(config)
        assert result is None


# ── Cross-references ─────────────────────────────────────────────────


class TestCrossReferences:
    @pytest.mark.asyncio
    @patch("src.pipeline.orchestrator.validate_articles")
    @patch("src.pipeline.orchestrator.ArticleTransformer")
    @patch("src.pipeline.orchestrator.extract_cross_references")
    @patch("src.pipeline.orchestrator.generate_reform_notifications", new_callable=AsyncMock, return_value=0)
    async def test_upserts_cross_references(self, mock_notif, mock_xref, mock_transformer, mock_validate):
        from src.models.diff import CrossReference

        mock_validate.return_value = QualityReport(code_id="penal_bc", total_articles=10)
        mock_transformer.return_value.transform.return_value = _parsed_article("1")
        mock_xref.return_value = [
            CrossReference(source_article_num="1", target_article_num="5")
        ]

        pipeline, _, _ = _make_pipeline()

        await pipeline.run(_code_config())

        pipeline.loader.upsert_relations.assert_called_once()

    @pytest.mark.asyncio
    @patch("src.pipeline.orchestrator.validate_articles")
    @patch("src.pipeline.orchestrator.ArticleTransformer")
    @patch("src.pipeline.orchestrator.extract_cross_references", return_value=[])
    @patch("src.pipeline.orchestrator.generate_reform_notifications", new_callable=AsyncMock, return_value=0)
    async def test_skips_upsert_when_no_refs(self, mock_notif, mock_xref, mock_transformer, mock_validate):
        mock_validate.return_value = QualityReport(code_id="penal_bc", total_articles=10)
        mock_transformer.return_value.transform.return_value = _parsed_article("1")

        pipeline, _, _ = _make_pipeline()

        await pipeline.run(_code_config())

        pipeline.loader.upsert_relations.assert_not_called()
