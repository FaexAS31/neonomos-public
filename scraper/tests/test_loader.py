"""Tests for pipeline/loader.py — ArticleLoader.

Uses mock async cursors to verify SQL generation, parameter passing,
and business logic without requiring a real database.
"""

import hashlib
import json
from unittest.mock import AsyncMock, MagicMock, patch
from uuid import uuid4

import pytest

from src.models.article import ParsedArticle
from src.models.diff import ArticleDiff, ChangeType, CrossReference
from src.pipeline.loader import ArticleLoader, UpsertStats


# ── Helpers ──────────────────────────────────────────────────────────


def _make_article(
    num: str = "1",
    content: str = "Test content",
    code_id: str = "penal_bc",
    source_url: str = "",
    source_page_num: int | None = None,
    source_document_id: str | None = None,
    embedding: list[float] | None = None,
) -> ParsedArticle:
    return ParsedArticle(
        code_id=code_id,
        book="Libro Primero",
        title="Título I",
        chapter="Capítulo I",
        article_num=num,
        content=content,
        source_url=source_url,
        source_page_num=source_page_num,
        source_document_id=source_document_id,
        embedding=embedding or [],
    )


def _make_diff(
    num: str = "1",
    code_id: str = "penal_bc",
    change: ChangeType = ChangeType.ADDED,
    changed_fields: dict | None = None,
) -> ArticleDiff:
    return ArticleDiff(
        article_num=num,
        code_id=code_id,
        change_type=change,
        changed_fields=changed_fields,
    )


def _mock_cursor(fetchone_val=None, fetchall_val=None):
    """Create a mock async cursor with context manager support."""
    cur = AsyncMock()
    cur.execute = AsyncMock()
    cur.executemany = AsyncMock()
    cur.fetchone = AsyncMock(return_value=fetchone_val)
    cur.fetchall = AsyncMock(return_value=fetchall_val or [])
    return cur


def _mock_conn(cursor):
    """Create a mock async connection wrapping a cursor."""
    conn = AsyncMock()
    # cursor() returns an async context manager that yields the cursor
    ctx = AsyncMock()
    ctx.__aenter__ = AsyncMock(return_value=cursor)
    ctx.__aexit__ = AsyncMock(return_value=False)
    conn.cursor = MagicMock(return_value=ctx)
    conn.commit = AsyncMock()
    return conn


# ── UpsertStats ──────────────────────────────────────────────────────


class TestUpsertStats:
    def test_defaults(self):
        stats = UpsertStats()
        assert stats.articles_found == 0
        assert stats.articles_inserted == 0
        assert stats.articles_updated == 0
        assert stats.articles_unchanged == 0
        assert stats.errors_count == 0

    def test_custom_values(self):
        stats = UpsertStats(articles_found=10, articles_inserted=3)
        assert stats.articles_found == 10
        assert stats.articles_inserted == 3


# ── get_existing_hashes ─────────────────────────────────────────────


class TestGetExistingHashes:
    @pytest.mark.asyncio
    async def test_returns_hash_map(self):
        cur = _mock_cursor(fetchall_val=[
            {"article_num": "1", "content_hash": "abc123"},
            {"article_num": "2", "content_hash": "def456"},
        ])
        conn = _mock_conn(cur)
        loader = ArticleLoader("postgresql://test")

        result = await loader.get_existing_hashes("penal_bc", conn=conn)

        assert result == {"1": "abc123", "2": "def456"}
        cur.execute.assert_called_once()
        sql = cur.execute.call_args[0][0]
        assert "SELECT article_num, content_hash" in sql
        assert cur.execute.call_args[0][1] == ("penal_bc",)

    @pytest.mark.asyncio
    async def test_skips_null_hashes(self):
        cur = _mock_cursor(fetchall_val=[
            {"article_num": "1", "content_hash": "abc123"},
            {"article_num": "2", "content_hash": None},
        ])
        conn = _mock_conn(cur)
        loader = ArticleLoader("postgresql://test")

        result = await loader.get_existing_hashes("penal_bc", conn=conn)
        assert "2" not in result
        assert result == {"1": "abc123"}

    @pytest.mark.asyncio
    async def test_empty_code(self):
        cur = _mock_cursor(fetchall_val=[])
        conn = _mock_conn(cur)
        loader = ArticleLoader("postgresql://test")

        result = await loader.get_existing_hashes("new_code", conn=conn)
        assert result == {}


# ── upsert_articles ─────────────────────────────────────────────────


class TestUpsertArticles:
    @pytest.mark.asyncio
    async def test_inserted_article_counts(self):
        article_id = str(uuid4())
        cur = _mock_cursor()
        # fetchone: article_id, dedup check (None=no existing), version_number
        cur.fetchone = AsyncMock(side_effect=[(article_id,), None, (1,)])
        conn = _mock_conn(cur)
        loader = ArticleLoader("postgresql://test")

        article = _make_article("1")
        diff = _make_diff("1", change=ChangeType.ADDED)

        stats = await loader.upsert_articles(
            "penal_bc", [article], [diff], "run-1", conn=conn
        )

        assert stats.articles_found == 1
        assert stats.articles_inserted == 1
        assert stats.articles_updated == 0
        assert stats.articles_unchanged == 0

    @pytest.mark.asyncio
    async def test_modified_article_counts(self):
        article_id = str(uuid4())
        cur = _mock_cursor()
        # fetchone: article_id, dedup check (None=no existing), version_number
        cur.fetchone = AsyncMock(side_effect=[(article_id,), None, (1,)])
        conn = _mock_conn(cur)
        loader = ArticleLoader("postgresql://test")

        article = _make_article("1")
        diff = _make_diff("1", change=ChangeType.MODIFIED, changed_fields={"content": True})

        stats = await loader.upsert_articles(
            "penal_bc", [article], [diff], "run-1", conn=conn
        )

        assert stats.articles_inserted == 0
        assert stats.articles_updated == 1

    @pytest.mark.asyncio
    async def test_unchanged_article_counts(self):
        cur = _mock_cursor()
        conn = _mock_conn(cur)
        loader = ArticleLoader("postgresql://test")

        article = _make_article("1")
        diff = _make_diff("1", change=ChangeType.UNCHANGED)

        stats = await loader.upsert_articles(
            "penal_bc", [article], [diff], "run-1", conn=conn
        )

        assert stats.articles_unchanged == 1
        assert stats.articles_inserted == 0
        assert stats.articles_updated == 0

    @pytest.mark.asyncio
    async def test_unchanged_touches_last_verified_at(self):
        cur = _mock_cursor()
        conn = _mock_conn(cur)
        loader = ArticleLoader("postgresql://test")

        article = _make_article("1")
        diff = _make_diff("1", change=ChangeType.UNCHANGED)

        await loader.upsert_articles(
            "penal_bc", [article], [diff], "run-1", conn=conn
        )

        # First execute call should be the last_verified_at update
        sql = cur.execute.call_args_list[0][0][0]
        assert "last_verified_at" in sql
        assert "UPDATE articles" in sql

    @pytest.mark.asyncio
    async def test_source_url_in_upsert_params(self):
        article_id = str(uuid4())
        cur = _mock_cursor()
        cur.fetchone = AsyncMock(side_effect=[(article_id,), None, (1,)])
        conn = _mock_conn(cur)
        loader = ArticleLoader("postgresql://test")

        article = _make_article(
            "1",
            source_url="https://congreso.gob.mx/ley.pdf#art-1",
            source_page_num=5,
            source_document_id="doc-uuid-123",
        )
        diff = _make_diff("1", change=ChangeType.ADDED)

        await loader.upsert_articles(
            "penal_bc", [article], [diff], "run-1", conn=conn
        )

        # First call is SAVEPOINT, second is the INSERT
        insert_call = cur.execute.call_args_list[1]
        params = insert_call[0][1]
        assert params["source_url"] == "https://congreso.gob.mx/ley.pdf#art-1"
        assert params["source_page_num"] == 5
        assert params["source_document_id"] == "doc-uuid-123"

    @pytest.mark.asyncio
    async def test_source_url_sql_includes_columns(self):
        article_id = str(uuid4())
        cur = _mock_cursor()
        cur.fetchone = AsyncMock(side_effect=[(article_id,), None, (1,)])
        conn = _mock_conn(cur)
        loader = ArticleLoader("postgresql://test")

        article = _make_article("1", source_url="https://example.com")
        diff = _make_diff("1", change=ChangeType.ADDED)

        await loader.upsert_articles(
            "penal_bc", [article], [diff], "run-1", conn=conn
        )

        # Find the INSERT call (skip SAVEPOINT)
        insert_calls = [c for c in cur.execute.call_args_list if "INSERT INTO articles" in str(c[0][0])]
        assert len(insert_calls) == 1
        sql = insert_calls[0][0][0]
        assert "source_url" in sql
        assert "source_page_num" in sql
        assert "source_document_id" in sql

    @pytest.mark.asyncio
    async def test_empty_source_url_becomes_none(self):
        article_id = str(uuid4())
        cur = _mock_cursor()
        cur.fetchone = AsyncMock(side_effect=[(article_id,), None, (1,)])
        conn = _mock_conn(cur)
        loader = ArticleLoader("postgresql://test")

        article = _make_article("1", source_url="")
        diff = _make_diff("1", change=ChangeType.ADDED)

        await loader.upsert_articles(
            "penal_bc", [article], [diff], "run-1", conn=conn
        )

        # Find the INSERT call
        insert_calls = [c for c in cur.execute.call_args_list if "INSERT INTO articles" in str(c[0][0])]
        params = insert_calls[0][0][1]
        assert params["source_url"] is None

    @pytest.mark.asyncio
    async def test_embedding_sets_vector(self):
        article_id = str(uuid4())
        cur = _mock_cursor()
        cur.fetchone = AsyncMock(side_effect=[(article_id,), None, (1,)])
        conn = _mock_conn(cur)
        loader = ArticleLoader("postgresql://test")

        article = _make_article("1", embedding=[0.1, 0.2, 0.3])
        diff = _make_diff("1", change=ChangeType.ADDED)

        await loader.upsert_articles(
            "penal_bc", [article], [diff], "run-1", conn=conn
        )

        # Find the embedding UPDATE call
        vector_calls = [c for c in cur.execute.call_args_list if "::vector" in str(c[0][0])]
        assert len(vector_calls) == 1
        assert vector_calls[0][0][1][0] == "[0.1,0.2,0.3]"

    @pytest.mark.asyncio
    async def test_version_created_for_added(self):
        article_id = str(uuid4())
        # fetchone returns article_id first, then version_number
        cur = _mock_cursor()
        cur.fetchone = AsyncMock(side_effect=[(article_id,), None, (1,)])
        conn = _mock_conn(cur)
        loader = ArticleLoader("postgresql://test")

        article = _make_article("1")
        diff = _make_diff("1", change=ChangeType.ADDED)

        await loader.upsert_articles(
            "penal_bc", [article], [diff], "run-1", conn=conn
        )

        # Check version INSERT was called with valid_from
        calls = cur.execute.call_args_list
        version_sql = [c for c in calls if "article_versions" in str(c[0][0]) and "INSERT" in str(c[0][0])]
        assert len(version_sql) >= 1
        assert "valid_from" in str(version_sql[0][0][0])
        assert "CURRENT_DATE" in str(version_sql[0][0][0])

    @pytest.mark.asyncio
    async def test_version_created_for_hierarchy_changed(self):
        """HIERARCHY_CHANGED also triggers version creation."""
        article_id = str(uuid4())
        cur = _mock_cursor()
        cur.fetchone = AsyncMock(side_effect=[(article_id,), None, (1,)])
        conn = _mock_conn(cur)
        loader = ArticleLoader("postgresql://test")

        article = _make_article("1")
        diff = _make_diff("1", change=ChangeType.HIERARCHY_CHANGED)

        await loader.upsert_articles(
            "penal_bc", [article], [diff], "run-1", conn=conn
        )

        calls = cur.execute.call_args_list
        version_sql = [c for c in calls if "article_versions" in str(c[0][0]) and "INSERT" in str(c[0][0])]
        assert len(version_sql) >= 1

    @pytest.mark.asyncio
    async def test_previous_version_valid_to_set(self):
        """When version > 1, previous version's valid_to is set."""
        article_id = str(uuid4())
        cur = _mock_cursor()
        # fetchone: article_id, then version_number = 3
        cur.fetchone = AsyncMock(side_effect=[(article_id,), None, (3,)])
        conn = _mock_conn(cur)
        loader = ArticleLoader("postgresql://test")

        article = _make_article("1")
        diff = _make_diff("1", change=ChangeType.MODIFIED)

        await loader.upsert_articles(
            "penal_bc", [article], [diff], "run-1", conn=conn
        )

        calls = cur.execute.call_args_list
        valid_to_sql = [c for c in calls if "valid_to = CURRENT_DATE" in str(c[0][0])]
        assert len(valid_to_sql) == 1
        # Should update version_number 2 (previous)
        assert valid_to_sql[0][0][1] == (article_id, 2)

    @pytest.mark.asyncio
    async def test_version_includes_changed_fields(self):
        article_id = str(uuid4())
        cur = _mock_cursor()
        cur.fetchone = AsyncMock(side_effect=[(article_id,), None, (2,)])
        conn = _mock_conn(cur)
        loader = ArticleLoader("postgresql://test")

        article = _make_article("1")
        diff = _make_diff("1", change=ChangeType.MODIFIED, changed_fields={"content": True})

        await loader.upsert_articles(
            "penal_bc", [article], [diff], "run-1", conn=conn
        )

        # Find the version INSERT call and check changed_fields param
        calls = cur.execute.call_args_list
        version_calls = [c for c in calls if "article_versions" in str(c[0][0]) and "INSERT" in str(c[0][0])]
        assert len(version_calls) == 1
        params = version_calls[0][0][1]
        # changed_fields is the 8th positional param (index 7)
        assert json.loads(params[7]) == {"content": True}

    @pytest.mark.asyncio
    async def test_error_increments_error_count(self):
        cur = _mock_cursor()
        cur.execute = AsyncMock(side_effect=Exception("DB error"))
        conn = _mock_conn(cur)
        loader = ArticleLoader("postgresql://test")

        article = _make_article("1")
        diff = _make_diff("1", change=ChangeType.ADDED)

        stats = await loader.upsert_articles(
            "penal_bc", [article], [diff], "run-1", conn=conn
        )

        assert stats.errors_count == 1
        assert stats.articles_inserted == 0

    @pytest.mark.asyncio
    async def test_mixed_articles(self):
        article_id = str(uuid4())
        cur = _mock_cursor()
        cur.fetchone = AsyncMock(side_effect=[(article_id,), None, (1,)])
        conn = _mock_conn(cur)
        loader = ArticleLoader("postgresql://test")

        articles = [_make_article("1"), _make_article("2")]
        diffs = [
            _make_diff("1", change=ChangeType.UNCHANGED),
            _make_diff("2", change=ChangeType.ADDED),
        ]

        stats = await loader.upsert_articles(
            "penal_bc", articles, diffs, "run-1", conn=conn
        )

        assert stats.articles_found == 2
        assert stats.articles_unchanged == 1
        assert stats.articles_inserted == 1

    @pytest.mark.asyncio
    async def test_no_diff_counts_as_unchanged(self):
        cur = _mock_cursor()
        conn = _mock_conn(cur)
        loader = ArticleLoader("postgresql://test")

        # Article with no matching diff
        articles = [_make_article("99")]
        diffs = []  # No diffs at all

        stats = await loader.upsert_articles(
            "penal_bc", articles, diffs, "run-1", conn=conn
        )

        assert stats.articles_unchanged == 1

    @pytest.mark.asyncio
    async def test_does_not_commit_internally(self):
        """Loader methods no longer commit — orchestrator owns the transaction."""
        cur = _mock_cursor()
        conn = _mock_conn(cur)
        loader = ArticleLoader("postgresql://test")

        articles = [_make_article("1")]
        diffs = [_make_diff("1", change=ChangeType.UNCHANGED)]

        await loader.upsert_articles(
            "penal_bc", articles, diffs, "run-1", conn=conn
        )

        conn.commit.assert_not_called()

    @pytest.mark.asyncio
    async def test_savepoint_on_article_upsert(self):
        """Each article upsert is wrapped in a SAVEPOINT."""
        article_id = str(uuid4())
        cur = _mock_cursor()
        cur.fetchone = AsyncMock(side_effect=[(article_id,), None, (1,)])
        conn = _mock_conn(cur)
        loader = ArticleLoader("postgresql://test")

        article = _make_article("1")
        diff = _make_diff("1", change=ChangeType.ADDED)

        await loader.upsert_articles(
            "penal_bc", [article], [diff], "run-1", conn=conn
        )

        sql_calls = [str(c[0][0]) for c in cur.execute.call_args_list]
        assert any("SAVEPOINT article_sp" in s for s in sql_calls)
        assert any("RELEASE SAVEPOINT article_sp" in s for s in sql_calls)

    @pytest.mark.asyncio
    async def test_savepoint_rollback_on_error(self):
        """Failed article upsert rolls back to SAVEPOINT, not the whole tx."""
        cur = _mock_cursor()
        call_count = 0

        async def _failing_execute(*args, **kwargs):
            nonlocal call_count
            call_count += 1
            # First call is SAVEPOINT, second is the INSERT that fails
            if call_count == 2:
                raise Exception("DB error")

        cur.execute = AsyncMock(side_effect=_failing_execute)
        conn = _mock_conn(cur)
        loader = ArticleLoader("postgresql://test")

        article = _make_article("1")
        diff = _make_diff("1", change=ChangeType.ADDED)

        stats = await loader.upsert_articles(
            "penal_bc", [article], [diff], "run-1", conn=conn
        )

        assert stats.errors_count == 1
        sql_calls = [str(c[0][0]) for c in cur.execute.call_args_list]
        assert any("ROLLBACK TO SAVEPOINT article_sp" in s for s in sql_calls)


# ── upsert_relations ────────────────────────────────────────────────


class TestUpsertRelations:
    @pytest.mark.asyncio
    async def test_empty_refs(self):
        loader = ArticleLoader("postgresql://test")
        result = await loader.upsert_relations("penal_bc", [])
        assert result == 0

    @pytest.mark.asyncio
    async def test_batch_loads_article_ids(self):
        cur = _mock_cursor(fetchall_val=[
            {"id": "id-1", "code_id": "penal_bc", "article_num": "1"},
            {"id": "id-5", "code_id": "penal_bc", "article_num": "5"},
        ])
        conn = _mock_conn(cur)
        loader = ArticleLoader("postgresql://test")

        refs = [CrossReference(
            source_article_num="1",
            target_article_num="5",
            context="ver art 5",
        )]

        count = await loader.upsert_relations("penal_bc", refs, conn=conn)

        assert count == 1
        # First call loads IDs, second call is executemany
        assert cur.execute.call_count >= 1
        cur.executemany.assert_called_once()

    @pytest.mark.asyncio
    async def test_skips_missing_source(self):
        cur = _mock_cursor(fetchall_val=[
            {"id": "id-5", "code_id": "penal_bc", "article_num": "5"},
        ])
        conn = _mock_conn(cur)
        loader = ArticleLoader("postgresql://test")

        refs = [CrossReference(
            source_article_num="999",  # Not in lookup
            target_article_num="5",
        )]

        count = await loader.upsert_relations("penal_bc", refs, conn=conn)
        assert count == 0

    @pytest.mark.asyncio
    async def test_skips_missing_target(self):
        cur = _mock_cursor(fetchall_val=[
            {"id": "id-1", "code_id": "penal_bc", "article_num": "1"},
        ])
        conn = _mock_conn(cur)
        loader = ArticleLoader("postgresql://test")

        refs = [CrossReference(
            source_article_num="1",
            target_article_num="999",  # Not in lookup
        )]

        count = await loader.upsert_relations("penal_bc", refs, conn=conn)
        assert count == 0

    @pytest.mark.asyncio
    async def test_cross_code_reference(self):
        cur = _mock_cursor(fetchall_val=[
            {"id": "id-1", "code_id": "penal_bc", "article_num": "1"},
            {"id": "id-fed-5", "code_id": "cpf", "article_num": "5"},
        ])
        conn = _mock_conn(cur)
        loader = ArticleLoader("postgresql://test")

        refs = [CrossReference(
            source_article_num="1",
            target_article_num="5",
            target_code_id="cpf",
        )]

        count = await loader.upsert_relations("penal_bc", refs, conn=conn)
        assert count == 1

        # Verify the SELECT included both codes
        select_sql = cur.execute.call_args_list[0][0][0]
        assert "IN" in select_sql

    @pytest.mark.asyncio
    async def test_context_truncated_to_200(self):
        cur = _mock_cursor(fetchall_val=[
            {"id": "id-1", "code_id": "penal_bc", "article_num": "1"},
            {"id": "id-5", "code_id": "penal_bc", "article_num": "5"},
        ])
        conn = _mock_conn(cur)
        loader = ArticleLoader("postgresql://test")

        long_context = "x" * 500
        refs = [CrossReference(
            source_article_num="1",
            target_article_num="5",
            context=long_context,
        )]

        await loader.upsert_relations("penal_bc", refs, conn=conn)

        params = cur.executemany.call_args[0][1]
        assert len(params[0][3]) == 200


# ── ensure_legal_code ───────────────────────────────────────────────


class TestEnsureLegalCode:
    @pytest.mark.asyncio
    async def test_inserts_with_on_conflict(self):
        cur = _mock_cursor()
        conn = _mock_conn(cur)
        loader = ArticleLoader("postgresql://test")

        await loader.ensure_legal_code(
            "penal_bc", "Código Penal BC", "bc", "penal",
            "https://congreso.gob.mx", conn=conn
        )

        sql = cur.execute.call_args[0][0]
        assert "INSERT INTO legal_codes" in sql
        assert "ON CONFLICT (id) DO NOTHING" in sql
        params = cur.execute.call_args[0][1]
        assert params[0] == "penal_bc"


# ── create_scrape_run ───────────────────────────────────────────────


class TestCreateScrapeRun:
    @pytest.mark.asyncio
    async def test_returns_run_id(self):
        run_id = str(uuid4())
        cur = _mock_cursor(fetchone_val=(run_id,))
        conn = _mock_conn(cur)
        loader = ArticleLoader("postgresql://test")

        result = await loader.create_scrape_run("penal_bc", "congreso_bc", conn=conn)

        assert result == run_id
        sql = cur.execute.call_args[0][0]
        assert "INSERT INTO scrape_runs" in sql
        assert "RETURNING id" in sql


# ── complete_scrape_run ─────────────────────────────────────────────


class TestCompleteScrapeRun:
    @pytest.mark.asyncio
    async def test_updates_status_and_stats(self):
        cur = _mock_cursor()
        conn = _mock_conn(cur)
        loader = ArticleLoader("postgresql://test")

        stats = UpsertStats(
            articles_found=100,
            articles_inserted=5,
            articles_updated=3,
            articles_unchanged=90,
            errors_count=2,
        )

        await loader.complete_scrape_run("run-1", stats, conn=conn)

        sql = cur.execute.call_args[0][0]
        assert "status = 'completed'" in sql
        assert "duration_seconds" in sql
        params = cur.execute.call_args[0][1]
        assert params[0] == 100  # articles_found
        assert params[4] == 2   # errors_count
        assert params[5] == "run-1"


# ── fail_scrape_run ─────────────────────────────────────────────────


class TestFailScrapeRun:
    @pytest.mark.asyncio
    async def test_stores_error_as_json(self):
        cur = _mock_cursor()
        conn = _mock_conn(cur)
        loader = ArticleLoader("postgresql://test")

        await loader.fail_scrape_run("run-1", "Connection timeout", conn=conn)

        sql = cur.execute.call_args[0][0]
        assert "status = 'failed'" in sql
        params = cur.execute.call_args[0][1]
        error_json = json.loads(params[0])
        assert error_json["error"] == "Connection timeout"
        assert params[1] == "run-1"


# ── update_legal_code_stats ─────────────────────────────────────────


class TestUpdateLegalCodeStats:
    @pytest.mark.asyncio
    async def test_updates_count_and_timestamp(self):
        cur = _mock_cursor()
        conn = _mock_conn(cur)
        loader = ArticleLoader("postgresql://test")

        await loader.update_legal_code_stats("penal_bc", 358, conn=conn)

        sql = cur.execute.call_args[0][0]
        assert "article_count = %s" in sql
        assert "last_scraped_at = now()" in sql
        params = cur.execute.call_args[0][1]
        assert params == (358, "penal_bc")


# ── store_source_document ───────────────────────────────────────────


class TestStoreSourceDocument:
    @pytest.mark.asyncio
    async def test_new_document_inserted(self):
        doc_id = str(uuid4())
        cur = _mock_cursor()
        # ON CONFLICT upsert returns id + is_new flag
        cur.fetchone = AsyncMock(return_value={"id": doc_id, "is_new": True})
        conn = _mock_conn(cur)
        loader = ArticleLoader("postgresql://test")

        content = b"<html>test content</html>"
        result = await loader.store_source_document(
            source_url="https://congreso.gob.mx/ley.pdf",
            raw_content=content,
            source_type="html",
            legal_code_id="penal_bc",
            scrape_run_id="run-1",
            conn=conn,
        )

        assert result == doc_id
        # Single upsert query with ON CONFLICT
        assert cur.execute.call_count == 1
        insert_sql = cur.execute.call_args_list[0][0][0]
        assert "INSERT INTO source_documents" in insert_sql
        assert "ON CONFLICT" in insert_sql

    @pytest.mark.asyncio
    async def test_existing_document_reused(self):
        existing_id = str(uuid4())
        cur = _mock_cursor()
        # ON CONFLICT returns existing id with is_new=False
        cur.fetchone = AsyncMock(return_value={"id": existing_id, "is_new": False})
        conn = _mock_conn(cur)
        loader = ArticleLoader("postgresql://test")

        content = b"existing content"
        result = await loader.store_source_document(
            source_url="https://example.com/doc.pdf",
            raw_content=content,
            source_type="pdf",
            legal_code_id="penal_bc",
            scrape_run_id="run-1",
            conn=conn,
        )

        assert result == existing_id
        # Single upsert query (ON CONFLICT handles dedup)
        assert cur.execute.call_count == 1

    @pytest.mark.asyncio
    async def test_checksum_computed_correctly(self):
        cur = _mock_cursor()
        doc_id = str(uuid4())
        cur.fetchone = AsyncMock(return_value={"id": doc_id, "is_new": True})
        conn = _mock_conn(cur)
        loader = ArticleLoader("postgresql://test")

        content = b"test pdf bytes"
        expected_checksum = hashlib.sha256(content).hexdigest()

        await loader.store_source_document(
            source_url="https://example.com",
            raw_content=content,
            source_type="pdf",
            legal_code_id="cpeum",
            scrape_run_id="run-1",
            conn=conn,
        )

        # Single upsert query uses the checksum
        upsert_params = cur.execute.call_args_list[0][0][1]
        assert upsert_params[1] == expected_checksum

    @pytest.mark.asyncio
    async def test_content_size_stored(self):
        cur = _mock_cursor()
        doc_id = str(uuid4())
        cur.fetchone = AsyncMock(return_value={"id": doc_id, "is_new": True})
        conn = _mock_conn(cur)
        loader = ArticleLoader("postgresql://test")

        content = b"x" * 12345

        await loader.store_source_document(
            source_url="https://example.com",
            raw_content=content,
            source_type="pdf",
            legal_code_id="cpeum",
            scrape_run_id="run-1",
            conn=conn,
        )

        upsert_params = cur.execute.call_args_list[0][0][1]
        assert upsert_params[4] == 12345  # content_size

    @pytest.mark.asyncio
    async def test_dedup_matches_on_code_id(self):
        """Same checksum but different code_id should NOT dedup (unique index is per code_id)."""
        cur = _mock_cursor()
        doc_id = str(uuid4())
        cur.fetchone = AsyncMock(return_value={"id": doc_id, "is_new": True})
        conn = _mock_conn(cur)
        loader = ArticleLoader("postgresql://test")

        content = b"shared content"
        await loader.store_source_document(
            source_url="https://example.com",
            raw_content=content,
            source_type="html",
            legal_code_id="different_code",
            scrape_run_id="run-1",
            conn=conn,
        )

        # Upsert uses legal_code_id in the INSERT (ON CONFLICT scoped by unique index)
        upsert_params = cur.execute.call_args_list[0][0][1]
        assert upsert_params[5] == "different_code"


# ── create_reform_decree ────────────────────────────────────────────


class TestCreateReformDecree:
    @pytest.mark.asyncio
    async def test_returns_decree_id(self):
        decree_id = str(uuid4())
        cur = _mock_cursor(fetchone_val=(decree_id,))
        conn = _mock_conn(cur)
        loader = ArticleLoader("postgresql://test")

        result = await loader.create_reform_decree(
            "penal_bc", "2026-01-15",
            effective_date="2026-02-15",
            decree_number="DEC-001",
            conn=conn,
        )

        assert result == decree_id
        sql = cur.execute.call_args[0][0]
        assert "INSERT INTO reform_decrees" in sql

    @pytest.mark.asyncio
    async def test_optional_fields_can_be_none(self):
        decree_id = str(uuid4())
        cur = _mock_cursor(fetchone_val=(decree_id,))
        conn = _mock_conn(cur)
        loader = ArticleLoader("postgresql://test")

        await loader.create_reform_decree(
            "penal_bc", "2026-01-15", conn=conn
        )

        params = cur.execute.call_args[0][1]
        assert params[2] is None  # effective_date
        assert params[3] is None  # decree_number


# ── link_decree_articles ────────────────────────────────────────────


class TestLinkDecreeArticles:
    @pytest.mark.asyncio
    async def test_empty_links(self):
        loader = ArticleLoader("postgresql://test")
        result = await loader.link_decree_articles("decree-1", [])
        assert result == 0

    @pytest.mark.asyncio
    async def test_links_articles(self):
        cur = _mock_cursor()
        conn = _mock_conn(cur)
        loader = ArticleLoader("postgresql://test")

        links = [
            {"article_id": "art-1", "change_type": "modified"},
            {"article_id": "art-2", "change_type": "added"},
        ]

        count = await loader.link_decree_articles("decree-1", links, conn=conn)

        assert count == 2
        assert cur.execute.call_count == 2
        sql = cur.execute.call_args_list[0][0][0]
        assert "INSERT INTO decree_articles" in sql
        assert "ON CONFLICT (decree_id, article_id) DO NOTHING" in sql


# ── _get_next_version ───────────────────────────────────────────────


class TestGetNextVersion:
    @pytest.mark.asyncio
    async def test_first_version(self):
        cur = _mock_cursor(fetchone_val=(1,))
        loader = ArticleLoader("postgresql://test")

        result = await loader._get_next_version(cur, "article-1")

        assert result == 1
        sql = cur.execute.call_args[0][0]
        assert "MAX(version_number)" in sql

    @pytest.mark.asyncio
    async def test_increments_version(self):
        cur = _mock_cursor(fetchone_val=(4,))
        loader = ArticleLoader("postgresql://test")

        result = await loader._get_next_version(cur, "article-1")
        assert result == 4


# ── Content hash includes hierarchy (P0-2) ────────────────────────


class TestContentHashIncludesHierarchy:
    def test_same_content_different_chapter_different_hash(self):
        """Hierarchy fields are part of content_hash — reorganizations are detected."""
        a1 = ParsedArticle(
            code_id="penal_bc",
            book="Libro I",
            title="Título I",
            chapter="Capítulo I",
            article_num="1",
            content="El delito se castiga con...",
        )
        a2 = ParsedArticle(
            code_id="penal_bc",
            book="Libro I",
            title="Título I",
            chapter="Capítulo II",  # Different chapter
            article_num="1",
            content="El delito se castiga con...",  # Same content
        )
        assert a1.content_hash != a2.content_hash

    def test_same_content_same_hierarchy_same_hash(self):
        a1 = ParsedArticle(
            code_id="penal_bc",
            book="Libro I",
            title="Título I",
            chapter="Capítulo I",
            article_num="1",
            content="El delito se castiga con...",
        )
        a2 = ParsedArticle(
            code_id="penal_bc",
            book="Libro I",
            title="Título I",
            chapter="Capítulo I",
            article_num="1",
            content="El delito se castiga con...",
        )
        assert a1.content_hash == a2.content_hash

    def test_hash_includes_book_title_chapter(self):
        """Verify all three hierarchy fields affect the hash."""
        import hashlib

        a = ParsedArticle(
            code_id="test",
            book="B",
            title="T",
            chapter="C",
            article_num="1",
            content="text",
        )
        expected = hashlib.sha256("B|T|C|text".encode("utf-8")).hexdigest()
        assert a.content_hash == expected
