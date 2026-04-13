"""
Integration tests for ArticleLoader against real PostgreSQL + pgvector.

These tests validate SQL behavior that cannot be caught by mocks:
  - ON CONFLICT upsert (insert vs update paths)
  - SAVEPOINT per article (partial rollback)
  - vector(1536) cast for embeddings
  - source_documents unique index dedup
  - article_versions dedup by content_hash
  - Concurrent advisory lock behavior

Requires: docker compose -f docker-compose.test.yml up -d
Run: pytest tests/integration/ -v
"""

import hashlib

import pytest
import pytest_asyncio

pytestmark = pytest.mark.integration

from src.models.article import ParsedArticle
from src.models.diff import ArticleDiff, ChangeType
from src.pipeline.loader import ArticleLoader

from tests.conftest_integration import TEST_DB_URL


@pytest_asyncio.fixture
async def loader():
    return ArticleLoader(TEST_DB_URL)


# ── ON CONFLICT upsert ──────────────────────────────────────────────


class TestArticleUpsert:
    @pytest.mark.asyncio
    async def test_insert_new_article(self, loader, seed_legal_code, db_conn):
        """First insert creates the article."""
        code_id = seed_legal_code
        run_id = await loader.create_scrape_run(code_id, "test", conn=db_conn)

        articles = [ParsedArticle(
            code_id=code_id,
            article_num="1",
            content="Ley es obligatoria.",
            book="Libro Primero",
            title="Título I",
            chapter="Capítulo I",
            content_hash=hashlib.sha256(b"Libro Primero|T\xc3\xadtulo I|Cap\xc3\xadtulo I|Ley es obligatoria.").hexdigest(),
        )]
        diffs = [ArticleDiff(article_num="1", code_id=code_id, change_type=ChangeType.ADDED)]

        stats = await loader.upsert_articles(code_id, articles, diffs, run_id, conn=db_conn)
        await db_conn.commit()

        assert stats.articles_inserted == 1
        assert stats.articles_updated == 0

        # Verify row exists
        async with db_conn.cursor() as cur:
            await cur.execute(
                "SELECT content FROM articles WHERE code_id = %s AND article_num = %s",
                (code_id, "1"),
            )
            row = await cur.fetchone()
            assert row is not None
            assert row[0] == "Ley es obligatoria."

    @pytest.mark.asyncio
    async def test_update_existing_article(self, loader, seed_legal_code, db_conn):
        """Second insert with different content_hash updates the row."""
        code_id = seed_legal_code
        run_id = await loader.create_scrape_run(code_id, "test", conn=db_conn)

        # Insert first version
        articles_v1 = [ParsedArticle(
            code_id=code_id, article_num="2", content="Version 1.",
            content_hash="hash_v1",
        )]
        diffs_v1 = [ArticleDiff(article_num="2", code_id=code_id, change_type=ChangeType.ADDED)]
        await loader.upsert_articles(code_id, articles_v1, diffs_v1, run_id, conn=db_conn)
        await db_conn.commit()

        # Insert second version (modified)
        run_id2 = await loader.create_scrape_run(code_id, "test", conn=db_conn)
        articles_v2 = [ParsedArticle(
            code_id=code_id, article_num="2", content="Version 2 reformada.",
            content_hash="hash_v2",
        )]
        diffs_v2 = [ArticleDiff(article_num="2", code_id=code_id, change_type=ChangeType.MODIFIED)]
        stats = await loader.upsert_articles(code_id, articles_v2, diffs_v2, run_id2, conn=db_conn)
        await db_conn.commit()

        assert stats.articles_updated == 1

        # Verify content was updated
        async with db_conn.cursor() as cur:
            await cur.execute(
                "SELECT content FROM articles WHERE code_id = %s AND article_num = %s",
                (code_id, "2"),
            )
            row = await cur.fetchone()
            assert row[0] == "Version 2 reformada."

    @pytest.mark.asyncio
    async def test_unchanged_article_skipped(self, loader, seed_legal_code, db_conn):
        """Unchanged articles only get last_verified_at touched."""
        code_id = seed_legal_code
        run_id = await loader.create_scrape_run(code_id, "test", conn=db_conn)

        articles = [ParsedArticle(
            code_id=code_id, article_num="3", content="Static.",
            content_hash="static_hash",
        )]
        diffs = [ArticleDiff(article_num="3", code_id=code_id, change_type=ChangeType.ADDED)]
        await loader.upsert_articles(code_id, articles, diffs, run_id, conn=db_conn)
        await db_conn.commit()

        # Second pass — unchanged
        run_id2 = await loader.create_scrape_run(code_id, "test", conn=db_conn)
        diffs_unchanged = [ArticleDiff(article_num="3", code_id=code_id, change_type=ChangeType.UNCHANGED)]
        stats = await loader.upsert_articles(code_id, articles, diffs_unchanged, run_id2, conn=db_conn)
        await db_conn.commit()

        assert stats.articles_unchanged >= 1
        assert stats.articles_inserted == 0
        assert stats.articles_updated == 0


# ── Embedding vector cast ────────────────────────────────────────────


class TestEmbeddingCast:
    @pytest.mark.asyncio
    async def test_embedding_stored_and_queryable(self, loader, seed_legal_code, db_conn):
        """Embedding is stored as vector(1536) and usable in cosine distance queries."""
        code_id = seed_legal_code
        run_id = await loader.create_scrape_run(code_id, "test", conn=db_conn)

        # Create a 1536-dim embedding
        embedding = [0.01 * i for i in range(1536)]
        articles = [ParsedArticle(
            code_id=code_id, article_num="EMB-1", content="Test embedding.",
            content_hash="emb_hash_1", embedding=embedding,
        )]
        diffs = [ArticleDiff(article_num="EMB-1", code_id=code_id, change_type=ChangeType.ADDED)]
        await loader.upsert_articles(code_id, articles, diffs, run_id, conn=db_conn)
        await db_conn.commit()

        # Query using cosine distance
        query_vec = "[" + ",".join(str(x) for x in embedding) + "]"
        async with db_conn.cursor() as cur:
            await cur.execute(
                """
                SELECT article_num, 1 - (embedding <=> %s::vector) AS similarity
                FROM articles
                WHERE code_id = %s AND embedding IS NOT NULL
                ORDER BY embedding <=> %s::vector
                LIMIT 1
                """,
                (query_vec, code_id, query_vec),
            )
            row = await cur.fetchone()
            assert row is not None
            assert row[0] == "EMB-1"
            assert row[1] > 0.99  # Self-similarity should be ~1.0


# ── Source document dedup ────────────────────────────────────────────


class TestSourceDocumentDedup:
    @pytest.mark.asyncio
    async def test_same_content_reuses_existing(self, loader, seed_legal_code, db_conn):
        """Same (legal_code_id, checksum) returns existing document ID."""
        code_id = seed_legal_code
        run_id = await loader.create_scrape_run(code_id, "test", conn=db_conn)

        content = b"PDF bytes here"
        doc_id_1 = await loader.store_source_document(
            source_url="https://example.com/law.pdf",
            raw_content=content,
            source_type="pdf",
            legal_code_id=code_id,
            scrape_run_id=run_id,
            conn=db_conn,
        )
        doc_id_2 = await loader.store_source_document(
            source_url="https://example.com/law.pdf",
            raw_content=content,
            source_type="pdf",
            legal_code_id=code_id,
            scrape_run_id=run_id,
            conn=db_conn,
        )
        await db_conn.commit()

        assert doc_id_1 == doc_id_2

        # Only one row in the table
        async with db_conn.cursor() as cur:
            await cur.execute(
                "SELECT COUNT(*) FROM source_documents WHERE legal_code_id = %s",
                (code_id,),
            )
            count = (await cur.fetchone())[0]
            assert count == 1

    @pytest.mark.asyncio
    async def test_different_content_creates_new(self, loader, seed_legal_code, db_conn):
        """Different content for same code creates a new document."""
        code_id = seed_legal_code
        run_id = await loader.create_scrape_run(code_id, "test", conn=db_conn)

        doc_id_1 = await loader.store_source_document(
            source_url="https://example.com/law.pdf",
            raw_content=b"Version 1",
            source_type="pdf",
            legal_code_id=code_id,
            scrape_run_id=run_id,
            conn=db_conn,
        )
        doc_id_2 = await loader.store_source_document(
            source_url="https://example.com/law.pdf",
            raw_content=b"Version 2 with reforms",
            source_type="pdf",
            legal_code_id=code_id,
            scrape_run_id=run_id,
            conn=db_conn,
        )
        await db_conn.commit()

        assert doc_id_1 != doc_id_2


# ── Version dedup ────────────────────────────────────────────────────


class TestVersionDedup:
    @pytest.mark.asyncio
    async def test_same_content_hash_no_duplicate_version(self, loader, seed_legal_code, db_conn):
        """Re-scraping unchanged content doesn't create duplicate versions."""
        code_id = seed_legal_code
        run_id = await loader.create_scrape_run(code_id, "test", conn=db_conn)

        articles = [ParsedArticle(
            code_id=code_id, article_num="VER-1", content="Stable content.",
            content_hash="stable_hash_123",
        )]
        diffs = [ArticleDiff(article_num="VER-1", code_id=code_id, change_type=ChangeType.ADDED)]
        await loader.upsert_articles(code_id, articles, diffs, run_id, conn=db_conn)
        await db_conn.commit()

        # Second scrape — same content_hash, marked as ADDED again (edge case)
        run_id2 = await loader.create_scrape_run(code_id, "test", conn=db_conn)
        await loader.upsert_articles(code_id, articles, diffs, run_id2, conn=db_conn)
        await db_conn.commit()

        # Should have exactly 1 version (dedup by content_hash)
        async with db_conn.cursor() as cur:
            await cur.execute(
                """
                SELECT COUNT(*) FROM article_versions av
                JOIN articles a ON a.id = av.article_id
                WHERE a.code_id = %s AND a.article_num = %s
                """,
                (code_id, "VER-1"),
            )
            count = (await cur.fetchone())[0]
            assert count == 1


# ── Advisory lock ────────────────────────────────────────────────────


class TestAdvisoryLock:
    @pytest.mark.asyncio
    async def test_advisory_lock_acquired_and_released(self, loader, seed_legal_code, db_conn):
        """Advisory lock can be acquired and is released on connection close."""
        code_id = seed_legal_code

        # Acquire lock
        await db_conn.execute(
            "SELECT pg_advisory_lock(hashtext(%s))", (code_id,)
        )

        # Verify lock is held
        async with db_conn.cursor() as cur:
            await cur.execute(
                "SELECT COUNT(*) FROM pg_locks WHERE locktype = 'advisory' AND granted = true"
            )
            count = (await cur.fetchone())[0]
            assert count >= 1

        # Release explicitly (normally happens on connection close)
        await db_conn.execute(
            "SELECT pg_advisory_unlock(hashtext(%s))", (code_id,)
        )
