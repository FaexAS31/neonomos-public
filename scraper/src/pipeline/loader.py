"""
Database loader using psycopg3 directly (not Prisma) for bulk operations.

Upsert strategy:
  - Uses ON CONFLICT (code_id, article_num) DO UPDATE
  - Only updates if content_hash has changed
  - Embedding is set via separate UPDATE with ::vector cast
  - Article versions are created for changed articles
"""

import hashlib
import json
from dataclasses import dataclass
from contextlib import asynccontextmanager
from typing import AsyncIterator

import psycopg
from psycopg.rows import dict_row

from src.models.article import ParsedArticle
from src.models.diff import ArticleDiff, ChangeType, CrossReference
from src.utils.logging import get_logger

log = get_logger(__name__)


@dataclass
class UpsertStats:
    articles_found: int = 0
    articles_inserted: int = 0
    articles_updated: int = 0
    articles_unchanged: int = 0
    errors_count: int = 0
    quality_score: float = 100.0


class ArticleLoader:
    """PostgreSQL loader for articles, relations, and versions."""

    def __init__(self, conninfo: str):
        self.conninfo = conninfo

    @asynccontextmanager
    async def connect(self) -> AsyncIterator[psycopg.AsyncConnection]:
        """Create a managed async connection with no statement timeout.

        Includes keepalive settings to detect dead connections faster.
        """
        async with await psycopg.AsyncConnection.connect(
            self.conninfo,
            keepalives=1,
            keepalives_idle=30,
            keepalives_interval=10,
            keepalives_count=3,
        ) as conn:
            await conn.execute("SET statement_timeout = 0")
            yield conn

    async def get_existing_hashes(
        self, code_id: str, conn: psycopg.AsyncConnection | None = None
    ) -> dict[str, str]:
        """Returns {article_num: content_hash} for all articles of a code."""
        async def _run(c: psycopg.AsyncConnection) -> dict[str, str]:
            async with c.cursor(row_factory=dict_row) as cur:
                await cur.execute(
                    "SELECT article_num, content_hash FROM articles WHERE code_id = %s",
                    (code_id,),
                )
                rows = await cur.fetchall()
                return {
                    r["article_num"]: r["content_hash"]
                    for r in rows
                    if r["content_hash"]
                }

        if conn:
            return await _run(conn)
        async with self.connect() as c:
            return await _run(c)

    async def upsert_articles(
        self,
        code_id: str,
        articles: list[ParsedArticle],
        diffs: list[ArticleDiff],
        run_id: str,
        conn: psycopg.AsyncConnection | None = None,
        commit_every: int = 200,
    ) -> UpsertStats:
        """Bulk upsert articles using ON CONFLICT.

        Optimization: inserts articles WITHOUT embeddings first (fast, no HNSW overhead),
        then batch-updates embeddings in a second pass.

        Commits every `commit_every` articles to avoid long-running transactions
        that may hit connection timeouts. Retries are safe due to ON CONFLICT
        and content_hash dedup on versions.
        """
        stats = UpsertStats(articles_found=len(articles))

        # Build a map of article_num -> diff for quick lookup
        diff_map = {d.article_num: d for d in diffs}

        async def _run(c: psycopg.AsyncConnection) -> None:
            total = len(articles)
            # Collect embeddings for batch update after all inserts
            pending_embeddings: list[tuple[str, str]] = []  # (article_id, embedding_str)

            async with c.cursor() as cur:
                # Batch touch unchanged articles in a single query
                unchanged_nums = [
                    a.article_num for a in articles
                    if diff_map.get(a.article_num) is None
                    or diff_map[a.article_num].change_type == ChangeType.UNCHANGED
                ]
                if unchanged_nums:
                    await cur.execute(
                        "UPDATE articles SET last_verified_at = now() "
                        "WHERE code_id = %s AND article_num = ANY(%s)",
                        (code_id, unchanged_nums),
                    )
                    stats.articles_unchanged = len(unchanged_nums)

                # Upsert changed articles (without embeddings — fast)
                changed = [
                    (a, diff_map[a.article_num])
                    for a in articles
                    if diff_map.get(a.article_num)
                    and diff_map[a.article_num].change_type != ChangeType.UNCHANGED
                ]

                for idx, (article, diff) in enumerate(changed):
                    if (idx + 1) % 20 == 0 or idx == 0:
                        log.info(
                            "upsert_progress",
                            code_id=code_id,
                            current=idx + 1,
                            total=len(changed),
                        )

                    try:
                        await cur.execute("SAVEPOINT article_sp")
                        # Upsert article WITHOUT embedding
                        await cur.execute(
                            """
                            INSERT INTO articles (
                                id, code_id, book, title, chapter, article_num,
                                content, hierarchy_path, content_hash,
                                source_url, source_page_num, source_document_id,
                                last_updated, last_verified_at
                            )
                            VALUES (
                                gen_random_uuid(), %(code_id)s, %(book)s, %(title)s,
                                %(chapter)s, %(article_num)s, %(content)s,
                                %(hierarchy_path)s, %(content_hash)s,
                                %(source_url)s, %(source_page_num)s, %(source_document_id)s,
                                CURRENT_DATE, now()
                            )
                            ON CONFLICT (code_id, article_num) DO UPDATE SET
                                book = EXCLUDED.book,
                                title = EXCLUDED.title,
                                chapter = EXCLUDED.chapter,
                                content = EXCLUDED.content,
                                hierarchy_path = EXCLUDED.hierarchy_path,
                                content_hash = EXCLUDED.content_hash,
                                source_url = EXCLUDED.source_url,
                                source_page_num = EXCLUDED.source_page_num,
                                source_document_id = EXCLUDED.source_document_id,
                                last_updated = CURRENT_DATE,
                                last_verified_at = now()
                            RETURNING id
                            """,
                            {
                                "code_id": article.code_id,
                                "book": article.book,
                                "title": article.title,
                                "chapter": article.chapter,
                                "article_num": article.article_num,
                                "content": article.content,
                                "hierarchy_path": article.hierarchy_path,
                                "content_hash": article.content_hash,
                                "source_url": article.source_url or None,
                                "source_page_num": article.source_page_num,
                                "source_document_id": article.source_document_id,
                            },
                        )

                        row = await cur.fetchone()
                        article_id = row[0]

                        # Queue embedding for batch update (skip HNSW per-row overhead)
                        if article.embedding:
                            embedding_str = (
                                f"[{','.join(str(x) for x in article.embedding)}]"
                            )
                            pending_embeddings.append((article_id, embedding_str))

                        # Create version record (with dedup)
                        if diff.change_type in (
                            ChangeType.ADDED,
                            ChangeType.MODIFIED,
                            ChangeType.HIERARCHY_CHANGED,
                        ):
                            # Use reform_date from scraper as effective_date
                            effective_date = article.reform_date  # ISO string or None

                            # Dedup: skip if a version with same content_hash exists
                            await cur.execute(
                                "SELECT id, effective_date FROM article_versions "
                                "WHERE article_id = %s AND content_hash = %s",
                                (article_id, article.content_hash),
                            )
                            existing_version = await cur.fetchone()
                            if existing_version:
                                # Backfill effective_date if it was NULL and we now have one
                                if effective_date and existing_version[1] is None:
                                    await cur.execute(
                                        "UPDATE article_versions SET effective_date = %s "
                                        "WHERE id = %s",
                                        (effective_date, existing_version[0]),
                                    )
                                    log.info(
                                        "version_effective_date_backfilled",
                                        article_num=article.article_num,
                                    )
                                else:
                                    log.debug(
                                        "version_dedup_skipped",
                                        article_num=article.article_num,
                                        content_hash=article.content_hash[:12],
                                    )
                                stats.articles_unchanged += 1
                                await cur.execute("RELEASE SAVEPOINT article_sp")
                                continue

                            version_num = await self._get_next_version(
                                cur, article_id
                            )
                            # Close out previous version's valid_to
                            if version_num > 1:
                                await cur.execute(
                                    "UPDATE article_versions SET valid_to = CURRENT_DATE "
                                    "WHERE article_id = %s AND version_number = %s",
                                    (article_id, version_num - 1),
                                )
                            await cur.execute(
                                """
                                INSERT INTO article_versions (
                                    id, article_id, scrape_run_id, content, content_hash,
                                    book, title, chapter, changed_fields, version_number,
                                    effective_date, decree_id, valid_from
                                ) VALUES (gen_random_uuid(), %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, CURRENT_DATE)
                                """,
                                (
                                    article_id,
                                    run_id,
                                    article.content,
                                    article.content_hash,
                                    article.book,
                                    article.title,
                                    article.chapter,
                                    json.dumps(diff.changed_fields)
                                    if diff.changed_fields
                                    else None,
                                    version_num,
                                    effective_date,
                                    None,  # decree_id
                                ),
                            )

                        if diff.change_type == ChangeType.ADDED:
                            stats.articles_inserted += 1
                        else:
                            stats.articles_updated += 1

                        await cur.execute("RELEASE SAVEPOINT article_sp")

                    except psycopg.OperationalError:
                        # Connection lost — no point continuing, let the retry loop handle it
                        log.error(
                            "connection_lost_during_upsert",
                            code_id=code_id,
                            article_num=article.article_num,
                        )
                        raise
                    except Exception:
                        try:
                            await cur.execute("ROLLBACK TO SAVEPOINT article_sp")
                        except Exception:
                            pass
                        log.exception(
                            "article_upsert_failed",
                            article_num=article.article_num,
                        )
                        stats.errors_count += 1
                        continue

                    # Chunked commit: flush to DB periodically to avoid
                    # long-running transactions that hit connection timeouts.
                    # Safe to retry — ON CONFLICT skips committed rows,
                    # version dedup skips committed versions.
                    if commit_every > 0 and (idx + 1) % commit_every == 0:
                        await c.commit()
                        log.info(
                            "chunked_commit",
                            code_id=code_id,
                            articles_so_far=idx + 1,
                        )

                # Batch update embeddings in chunks
                if pending_embeddings:
                    log.info(
                        "batch_embedding_update",
                        code_id=code_id,
                        count=len(pending_embeddings),
                    )
                    for emb_idx, (emb_id, emb_str) in enumerate(pending_embeddings):
                        await cur.execute(
                            "UPDATE articles SET embedding = %s::vector WHERE id = %s",
                            (emb_str, emb_id),
                        )
                        if commit_every > 0 and (emb_idx + 1) % commit_every == 0:
                            await c.commit()
                    log.info(
                        "batch_embedding_complete",
                        code_id=code_id,
                        count=len(pending_embeddings),
                    )

        if conn:
            await _run(conn)
        else:
            async with self.connect() as c:
                await _run(c)

        log.info(
            "upsert_complete",
            code_id=code_id,
            inserted=stats.articles_inserted,
            updated=stats.articles_updated,
            unchanged=stats.articles_unchanged,
            errors=stats.errors_count,
        )
        return stats

    async def upsert_relations(
        self,
        code_id: str,
        refs: list[CrossReference],
        conn: psycopg.AsyncConnection | None = None,
    ) -> int:
        """Upsert cross-references into article_relations table.

        Uses batch-loaded article ID lookup to avoid N+1 queries.
        """
        if not refs:
            return 0

        count = 0

        async def _run(c: psycopg.AsyncConnection) -> None:
            nonlocal count
            async with c.cursor(row_factory=dict_row) as cur:
                # Batch-load article IDs for this code and all target codes
                target_codes = {code_id}
                for ref in refs:
                    if ref.target_code_id:
                        target_codes.add(ref.target_code_id)

                # Single query: load all article IDs for relevant codes
                placeholders = ",".join(["%s"] * len(target_codes))
                await cur.execute(
                    f"SELECT id, code_id, article_num FROM articles WHERE code_id IN ({placeholders})",
                    tuple(target_codes),
                )
                rows = await cur.fetchall()
                # Build lookup: (code_id, article_num) -> uuid
                id_lookup: dict[tuple[str, str], str] = {
                    (r["code_id"], r["article_num"]): r["id"] for r in rows
                }

                log.info(
                    "relation_ids_loaded",
                    codes=len(target_codes),
                    articles=len(id_lookup),
                )

                # Build params for batch insert
                params_list = []
                for ref in refs:
                    source_id = id_lookup.get((code_id, ref.source_article_num))
                    if not source_id:
                        continue

                    target_code = ref.target_code_id or code_id
                    target_id = id_lookup.get((target_code, ref.target_article_num))
                    if not target_id:
                        continue

                    params_list.append((
                        source_id,
                        target_id,
                        "referencia",
                        ref.context[:200] if ref.context else None,
                        "regex",
                        ref.category,
                    ))

                if params_list:
                    await cur.executemany(
                        """
                        INSERT INTO article_relations (
                            id, source_article_id, target_article_id,
                            relation_type, context, discovery_method, category
                        )
                        VALUES (gen_random_uuid(), %s, %s, %s, %s, %s, %s)
                        ON CONFLICT (source_article_id, target_article_id, relation_type, discovery_method)
                        DO NOTHING
                        """,
                        params_list,
                    )
                    count = len(params_list)


        if conn:
            await _run(conn)
        else:
            async with self.connect() as c:
                await _run(c)

        log.info("relations_upserted", code_id=code_id, count=count)
        return count

    async def ensure_legal_code(
        self,
        code_id: str,
        name: str,
        jurisdiction: str,
        code_type: str,
        source_url: str,
        conn: psycopg.AsyncConnection | None = None,
    ) -> None:
        """Ensure a legal_codes record exists for this code."""
        async def _run(c: psycopg.AsyncConnection) -> None:
            async with c.cursor() as cur:
                await cur.execute(
                    """
                    INSERT INTO legal_codes (
                        id, name, jurisdiction, code_type, source_url,
                        created_at, updated_at
                    )
                    VALUES (%s, %s, %s, %s, %s, now(), now())
                    ON CONFLICT (id) DO NOTHING
                    """,
                    (code_id, name, jurisdiction, code_type, source_url),
                )

        if conn:
            await _run(conn)
        else:
            async with self.connect() as c:
                await _run(c)

    async def create_scrape_run(
        self, code_id: str, source: str, conn: psycopg.AsyncConnection | None = None
    ) -> str:
        """Create a new scrape_runs record and return its ID."""
        async def _run(c: psycopg.AsyncConnection) -> str:
            async with c.cursor() as cur:
                await cur.execute(
                    """
                    INSERT INTO scrape_runs (id, code_id, source)
                    VALUES (gen_random_uuid(), %s, %s)
                    RETURNING id
                    """,
                    (code_id, source),
                )
                row = await cur.fetchone()
                return str(row[0])

        if conn:
            return await _run(conn)
        async with self.connect() as c:
            return await _run(c)

    async def complete_scrape_run(
        self, run_id: str, stats: UpsertStats, conn: psycopg.AsyncConnection | None = None
    ) -> None:
        """Mark a scrape run as completed with final stats."""
        async def _run(c: psycopg.AsyncConnection) -> None:
            async with c.cursor() as cur:
                await cur.execute(
                    """
                    UPDATE scrape_runs SET
                        status = 'completed',
                        articles_found = %s,
                        articles_inserted = %s,
                        articles_updated = %s,
                        articles_unchanged = %s,
                        errors_count = %s,
                        completed_at = now(),
                        duration_seconds = EXTRACT(EPOCH FROM (now() - started_at))
                    WHERE id = %s
                    """,
                    (
                        stats.articles_found,
                        stats.articles_inserted,
                        stats.articles_updated,
                        stats.articles_unchanged,
                        stats.errors_count,
                        run_id,
                    ),
                )

        if conn:
            await _run(conn)
        else:
            async with self.connect() as c:
                await _run(c)

    async def fail_scrape_run(
        self, run_id: str, error: str, conn: psycopg.AsyncConnection | None = None
    ) -> None:
        """Mark a scrape run as failed."""
        async def _run(c: psycopg.AsyncConnection) -> None:
            async with c.cursor() as cur:
                await cur.execute(
                    """
                    UPDATE scrape_runs SET
                        status = 'failed',
                        error_details = %s::jsonb,
                        completed_at = now(),
                        duration_seconds = EXTRACT(EPOCH FROM (now() - started_at))
                    WHERE id = %s
                    """,
                    (json.dumps({"error": error}), run_id),
                )

        if conn:
            await _run(conn)
        else:
            async with self.connect() as c:
                await _run(c)

    async def update_legal_code_stats(
        self,
        code_id: str,
        article_count: int,
        reform_date: str | None = None,
        conn: psycopg.AsyncConnection | None = None,
    ) -> None:
        """Update legal_codes with latest stats and reform date."""
        async def _run(c: psycopg.AsyncConnection) -> None:
            async with c.cursor() as cur:
                if reform_date:
                    await cur.execute(
                        """
                        UPDATE legal_codes SET
                            article_count = %s,
                            last_scraped_at = now(),
                            last_changed_at = %s::date,
                            updated_at = now()
                        WHERE id = %s
                        """,
                        (article_count, reform_date, code_id),
                    )
                else:
                    await cur.execute(
                        """
                        UPDATE legal_codes SET
                            article_count = %s,
                            last_scraped_at = now(),
                            updated_at = now()
                        WHERE id = %s
                        """,
                        (article_count, code_id),
                    )

        if conn:
            await _run(conn)
        else:
            async with self.connect() as c:
                await _run(c)

    async def set_legal_code_metadata(
        self,
        code_id: str,
        metadata: dict,
        conn: psycopg.AsyncConnection | None = None,
    ) -> None:
        """Merge JSON metadata into legal_codes.metadata (JSONB column)."""
        async def _run(c: psycopg.AsyncConnection) -> None:
            async with c.cursor() as cur:
                await cur.execute(
                    "UPDATE legal_codes SET metadata = COALESCE(metadata, '{}'::jsonb) || %s::jsonb "
                    "WHERE id = %s",
                    (json.dumps(metadata), code_id),
                )

        if conn:
            await _run(conn)
        else:
            async with self.connect() as c:
                await _run(c)

    async def create_reform_decree(
        self,
        code_id: str,
        publish_date: str,
        effective_date: str | None = None,
        decree_number: str | None = None,
        description: str | None = None,
        source_url: str | None = None,
        official_gazette: str | None = None,
        conn: psycopg.AsyncConnection | None = None,
    ) -> str:
        """Create a reform decree record and return its ID."""
        async def _run(c: psycopg.AsyncConnection) -> str:
            async with c.cursor() as cur:
                await cur.execute(
                    """
                    INSERT INTO reform_decrees (
                        id, code_id, publish_date, effective_date,
                        decree_number, description, source_url, official_gazette
                    )
                    VALUES (gen_random_uuid(), %s, %s, %s, %s, %s, %s, %s)
                    RETURNING id
                    """,
                    (
                        code_id,
                        publish_date,
                        effective_date,
                        decree_number,
                        description,
                        source_url,
                        official_gazette,
                    ),
                )
                row = await cur.fetchone()
                return str(row[0])

        if conn:
            return await _run(conn)
        async with self.connect() as c:
            return await _run(c)

    async def link_decree_articles(
        self,
        decree_id: str,
        article_links: list[dict],
        conn: psycopg.AsyncConnection | None = None,
    ) -> int:
        """Link articles to a decree. Each dict: {article_id, change_type}."""
        if not article_links:
            return 0

        count = 0

        async def _run(c: psycopg.AsyncConnection) -> None:
            nonlocal count
            async with c.cursor() as cur:
                for link in article_links:
                    try:
                        await cur.execute(
                            """
                            INSERT INTO decree_articles (id, decree_id, article_id, change_type)
                            VALUES (gen_random_uuid(), %s, %s, %s)
                            ON CONFLICT (decree_id, article_id) DO NOTHING
                            """,
                            (decree_id, link["article_id"], link["change_type"]),
                        )
                        count += 1
                    except Exception:
                        log.exception(
                            "decree_article_link_failed",
                            decree_id=decree_id,
                            article_id=link.get("article_id"),
                        )

        if conn:
            await _run(conn)
        else:
            async with self.connect() as c:
                await _run(c)

        log.info("decree_articles_linked", decree_id=decree_id, count=count)
        return count

    async def store_source_document(
        self,
        source_url: str,
        raw_content: bytes,
        source_type: str,
        legal_code_id: str,
        scrape_run_id: str,
        conn: psycopg.AsyncConnection | None = None,
    ) -> str:
        """Store a source document with checksum-based dedup.

        Returns the document ID (existing or newly created).
        """
        checksum = hashlib.sha256(raw_content).hexdigest()

        async def _run(c: psycopg.AsyncConnection) -> str:
            async with c.cursor(row_factory=dict_row) as cur:
                # Atomic upsert using the unique index on (legal_code_id, checksum).
                # If document already exists, return existing ID without re-storing content.
                await cur.execute(
                    """
                    INSERT INTO source_documents (
                        id, source_url, fetched_at, checksum, raw_content,
                        source_type, content_size, legal_code_id, scrape_run_id
                    )
                    VALUES (
                        gen_random_uuid(), %s, now(), %s, %s,
                        %s, %s, %s, %s
                    )
                    ON CONFLICT (legal_code_id, checksum) DO UPDATE SET
                        fetched_at = now()
                    RETURNING id, (xmax = 0) AS is_new
                    """,
                    (
                        source_url,
                        checksum,
                        raw_content,
                        source_type,
                        len(raw_content),
                        legal_code_id,
                        scrape_run_id,
                    ),
                )
                row = await cur.fetchone()
                doc_id = str(row["id"])
                if row["is_new"]:
                    log.info(
                        "source_document_stored",
                        id=doc_id[:8],
                        checksum=checksum[:12],
                        size=len(raw_content),
                        source_type=source_type,
                    )
                else:
                    log.info(
                        "source_document_reused",
                        checksum=checksum[:12],
                        legal_code_id=legal_code_id,
                    )
                return doc_id

        if conn:
            return await _run(conn)
        async with self.connect() as c:
            return await _run(c)

    async def _get_next_version(self, cur, article_id: str) -> int:
        """Get the next version number for an article.

        Single-threaded scraper — no FOR UPDATE needed.
        (FOR UPDATE is not allowed with aggregate functions in PostgreSQL.)
        """
        await cur.execute(
            """
            SELECT COALESCE(MAX(version_number), 0) + 1
            FROM article_versions WHERE article_id = %s
            """,
            (article_id,),
        )
        row = await cur.fetchone()
        return row[0]

    async def backfill_effective_dates(self) -> int:
        """Backfill article_versions.effective_date from legal_codes.last_changed_at.

        Uses chunked commits (500 rows) to avoid connection timeouts.
        Runs through the scraper's own connection which has statement_timeout=0.
        """
        total = 0
        async with self.connect() as conn:
            while True:
                async with conn.cursor() as cur:
                    await cur.execute(
                        """
                        WITH batch AS (
                            SELECT av.id, lc.last_changed_at
                            FROM article_versions av
                            JOIN articles a ON a.id = av.article_id
                            JOIN legal_codes lc ON lc.id = a.code_id
                            WHERE av.effective_date IS NULL
                              AND lc.last_changed_at IS NOT NULL
                            LIMIT 500
                        )
                        UPDATE article_versions SET effective_date = batch.last_changed_at
                        FROM batch WHERE article_versions.id = batch.id
                        """,
                    )
                    updated = cur.rowcount or 0
                await conn.commit()
                total += updated
                if updated == 0:
                    break
                if total % 5000 == 0:
                    log.info("backfill_progress", rows=total)
        log.info("backfill_complete", total_rows=total)
        return total

    async def get_articles_missing_embeddings(
        self,
        code_id: str | None = None,
        limit: int = 500,
        conn: psycopg.AsyncConnection | None = None,
    ) -> list[dict]:
        """Fetch articles that have content but no embedding vector.

        Returns list of {id, code_id, article_num, content} dicts.
        """
        async def _run(c: psycopg.AsyncConnection) -> list[dict]:
            async with c.cursor(row_factory=dict_row) as cur:
                if code_id:
                    await cur.execute(
                        """
                        SELECT id, code_id, article_num, content
                        FROM articles
                        WHERE embedding IS NULL
                          AND content IS NOT NULL
                          AND code_id = %s
                        ORDER BY code_id, article_num
                        LIMIT %s
                        """,
                        (code_id, limit),
                    )
                else:
                    await cur.execute(
                        """
                        SELECT id, code_id, article_num, content
                        FROM articles
                        WHERE embedding IS NULL
                          AND content IS NOT NULL
                        ORDER BY code_id, article_num
                        LIMIT %s
                        """,
                        (limit,),
                    )
                return await cur.fetchall()

        if conn:
            return await _run(conn)
        async with self.connect() as c:
            return await _run(c)

    async def batch_update_embeddings(
        self,
        updates: list[tuple[str, list[float]]],
        conn: psycopg.AsyncConnection | None = None,
        commit_every: int = 100,
    ) -> int:
        """Batch update embedding vectors for articles by ID.

        Args:
            updates: list of (article_id, embedding_vector) tuples
            commit_every: commit after this many updates

        Returns count of updated rows.
        """
        if not updates:
            return 0

        async def _run(c: psycopg.AsyncConnection) -> int:
            count = 0
            async with c.cursor() as cur:
                for i, (article_id, embedding) in enumerate(updates):
                    embedding_str = f"[{','.join(str(x) for x in embedding)}]"
                    await cur.execute(
                        "UPDATE articles SET embedding = %s::vector WHERE id = %s",
                        (embedding_str, article_id),
                    )
                    count += 1
                    if commit_every > 0 and (i + 1) % commit_every == 0:
                        await c.commit()
                        log.info("reembed_commit", count=count)
                await c.commit()
            return count

        if conn:
            return await _run(conn)
        async with self.connect() as c:
            return await _run(c)

    async def store_notification_failure(
        self,
        code_id: str,
        article_num: str | None,
        change_type: str | None,
        error_message: str,
        conn: psycopg.AsyncConnection | None = None,
    ) -> None:
        """Store a failed notification in the DLQ for later retry."""
        async def _run(c: psycopg.AsyncConnection) -> None:
            async with c.cursor() as cur:
                await cur.execute(
                    """
                    INSERT INTO notification_failures (
                        id, code_id, article_num, change_type,
                        error_message, retry_count, next_retry_at
                    )
                    VALUES (
                        gen_random_uuid(), %s, %s, %s,
                        %s, 0, NOW() + INTERVAL '5 minutes'
                    )
                    """,
                    (code_id, article_num, change_type, error_message[:500]),
                )

        if conn:
            await _run(conn)
        else:
            async with self.connect() as c:
                await _run(c)
                await c.commit()

    async def store_scrape_metadata(
        self,
        run_id: str,
        metadata: dict,
        conn: psycopg.AsyncConnection | None = None,
    ) -> None:
        """Store ingestion report metadata in scrape_runs."""
        async def _run(c: psycopg.AsyncConnection) -> None:
            async with c.cursor() as cur:
                await cur.execute(
                    "UPDATE scrape_runs SET metadata = %s::jsonb WHERE id = %s",
                    (json.dumps(metadata), run_id),
                )

        if conn:
            await _run(conn)
        else:
            async with self.connect() as c:
                await _run(c)
