"""
Link jurisprudence and CIDH cases to articles via embedding similarity.

Uses pgvector cosine distance to find the most relevant articles for each
jurisprudence record and CIDH case, then inserts into the junction tables
(article_jurisprudence, article_cidh).

Optionally generates missing embeddings before linking.

Usage via CLI:
  jm-scrape link-juris --threshold 0.75 --top-k 5
  jm-scrape link-juris --generate-embeddings --threshold 0.70
"""

from dataclasses import dataclass

import psycopg
from psycopg.rows import dict_row

from src.config.settings import ScraperSettings
from src.pipeline.embeddings import EmbeddingClient
from src.utils.logging import get_logger

log = get_logger(__name__)


@dataclass
class LinkStats:
    """Statistics for a jurisprudence-article linking run."""

    juris_total: int = 0
    juris_with_embedding: int = 0
    juris_embeddings_generated: int = 0
    juris_links_inserted: int = 0
    juris_links_skipped: int = 0

    cidh_total: int = 0
    cidh_with_embedding: int = 0
    cidh_embeddings_generated: int = 0
    cidh_links_inserted: int = 0
    cidh_links_skipped: int = 0

    articles_with_embedding: int = 0
    errors: int = 0


async def _count_embeddings(conn: psycopg.AsyncConnection) -> dict[str, int]:
    """Count records with and without embeddings across tables."""
    counts: dict[str, int] = {}
    async with conn.cursor(row_factory=dict_row) as cur:
        await cur.execute(
            "SELECT COUNT(*) AS total, "
            "COUNT(embedding) AS with_emb FROM articles"
        )
        row = await cur.fetchone()
        counts["articles_total"] = row["total"]
        counts["articles_with_emb"] = row["with_emb"]

        await cur.execute(
            "SELECT COUNT(*) AS total, "
            "COUNT(embedding) AS with_emb FROM jurisprudence"
        )
        row = await cur.fetchone()
        counts["juris_total"] = row["total"]
        counts["juris_with_emb"] = row["with_emb"]

        await cur.execute(
            "SELECT COUNT(*) AS total, "
            "COUNT(embedding) AS with_emb FROM cidh_cases"
        )
        row = await cur.fetchone()
        counts["cidh_total"] = row["total"]
        counts["cidh_with_emb"] = row["with_emb"]

    return counts


async def _generate_missing_embeddings(
    conn: psycopg.AsyncConnection,
    embedding_client: EmbeddingClient,
    table: str,
    text_sql: str,
    batch_size: int = 200,
) -> int:
    """Generate embeddings for records that are missing them.

    Args:
        conn: Database connection.
        embedding_client: OpenAI embedding client.
        table: Table name ('jurisprudence' or 'cidh_cases').
        text_sql: SQL expression to build embedding text from columns.
        batch_size: Records per batch.

    Returns:
        Number of embeddings generated.
    """
    generated = 0

    async with conn.cursor(row_factory=dict_row) as cur:
        await cur.execute(
            f"SELECT COUNT(*) AS cnt FROM {table} WHERE embedding IS NULL"
        )
        row = await cur.fetchone()
        missing = row["cnt"]

    if missing == 0:
        log.info("no_missing_embeddings", table=table)
        return 0

    log.info("generating_missing_embeddings", table=table, missing=missing)

    offset = 0
    while True:
        async with conn.cursor(row_factory=dict_row) as cur:
            await cur.execute(
                f"SELECT id, {text_sql} AS emb_text "
                f"FROM {table} WHERE embedding IS NULL "
                f"ORDER BY id LIMIT %s OFFSET %s",
                (batch_size, offset),
            )
            rows = await cur.fetchall()

        if not rows:
            break

        texts = [r["emb_text"] for r in rows]
        ids = [r["id"] for r in rows]

        try:
            embeddings = await embedding_client.generate_batch(texts)
        except Exception:
            log.exception(
                "embedding_generation_failed",
                table=table,
                batch_offset=offset,
            )
            offset += batch_size
            continue

        async with conn.cursor() as cur:
            for record_id, emb in zip(ids, embeddings):
                emb_str = f"[{','.join(str(x) for x in emb)}]"
                await cur.execute(
                    f"UPDATE {table} SET embedding = %s::vector WHERE id = %s",
                    (emb_str, record_id),
                )
            await conn.commit()

        generated += len(rows)
        log.info(
            "embeddings_batch_complete",
            table=table,
            batch=len(rows),
            total_generated=generated,
            remaining=missing - generated,
        )
        offset += batch_size

    return generated


async def _link_jurisprudence_to_articles(
    conn: psycopg.AsyncConnection,
    threshold: float,
    top_k: int,
) -> tuple[int, int]:
    """Link jurisprudence records to articles via cosine similarity.

    Uses CROSS JOIN LATERAL to find top-K nearest article neighbors
    for each jurisprudence record that has an embedding.

    Returns (inserted, skipped).
    """
    log.info(
        "linking_jurisprudence",
        threshold=threshold,
        top_k=top_k,
    )

    async with conn.cursor(row_factory=dict_row) as cur:
        # Find all jurisprudence-article pairs above threshold
        await cur.execute(
            """
            SELECT
                j.id AS juris_id,
                neighbor.article_id,
                neighbor.similarity
            FROM jurisprudence j
            CROSS JOIN LATERAL (
                SELECT
                    a.id AS article_id,
                    1 - (j.embedding <=> a.embedding) AS similarity
                FROM articles a
                WHERE a.embedding IS NOT NULL
                ORDER BY j.embedding <=> a.embedding
                LIMIT %s
            ) neighbor
            WHERE j.embedding IS NOT NULL
              AND neighbor.similarity >= %s
            ORDER BY neighbor.similarity DESC
            """,
            (top_k, threshold),
        )
        pairs = await cur.fetchall()

    log.info("jurisprudence_pairs_found", total=len(pairs))

    inserted = 0
    skipped = 0

    async with conn.cursor() as cur:
        for pair in pairs:
            try:
                await cur.execute(
                    """
                    INSERT INTO article_jurisprudence (
                        id, article_id, jurisprudence_id,
                        relevance_score, discovery_method, context
                    )
                    SELECT gen_random_uuid(), %s, %s, %s, %s, NULL
                    WHERE NOT EXISTS (
                        SELECT 1 FROM article_jurisprudence
                        WHERE article_id = %s AND jurisprudence_id = %s
                    )
                    """,
                    (
                        pair["article_id"],
                        pair["juris_id"],
                        round(pair["similarity"], 4),
                        "semantic",
                        pair["article_id"],
                        pair["juris_id"],
                    ),
                )
                if cur.rowcount and cur.rowcount > 0:
                    inserted += 1
                else:
                    skipped += 1
            except Exception:
                log.exception(
                    "juris_link_insert_failed",
                    juris_id=pair["juris_id"],
                    article_id=pair["article_id"],
                )
                skipped += 1

        await conn.commit()

    log.info(
        "jurisprudence_linking_complete",
        inserted=inserted,
        skipped=skipped,
    )
    return inserted, skipped


async def _link_cidh_to_articles(
    conn: psycopg.AsyncConnection,
    threshold: float,
    top_k: int,
) -> tuple[int, int]:
    """Link CIDH cases to articles via cosine similarity.

    Returns (inserted, skipped).
    """
    log.info(
        "linking_cidh",
        threshold=threshold,
        top_k=top_k,
    )

    async with conn.cursor(row_factory=dict_row) as cur:
        await cur.execute(
            """
            SELECT
                c.id AS cidh_id,
                neighbor.article_id,
                neighbor.similarity
            FROM cidh_cases c
            CROSS JOIN LATERAL (
                SELECT
                    a.id AS article_id,
                    1 - (c.embedding <=> a.embedding) AS similarity
                FROM articles a
                WHERE a.embedding IS NOT NULL
                ORDER BY c.embedding <=> a.embedding
                LIMIT %s
            ) neighbor
            WHERE c.embedding IS NOT NULL
              AND neighbor.similarity >= %s
            ORDER BY neighbor.similarity DESC
            """,
            (top_k, threshold),
        )
        pairs = await cur.fetchall()

    log.info("cidh_pairs_found", total=len(pairs))

    inserted = 0
    skipped = 0

    async with conn.cursor() as cur:
        for pair in pairs:
            try:
                await cur.execute(
                    """
                    INSERT INTO article_cidh (
                        id, article_id, cidh_case_id,
                        relevance_score, discovery_method, context
                    )
                    SELECT gen_random_uuid(), %s, %s, %s, %s, NULL
                    WHERE NOT EXISTS (
                        SELECT 1 FROM article_cidh
                        WHERE article_id = %s AND cidh_case_id = %s
                    )
                    """,
                    (
                        pair["article_id"],
                        pair["cidh_id"],
                        round(pair["similarity"], 4),
                        "semantic",
                        pair["article_id"],
                        pair["cidh_id"],
                    ),
                )
                if cur.rowcount and cur.rowcount > 0:
                    inserted += 1
                else:
                    skipped += 1
            except Exception:
                log.exception(
                    "cidh_link_insert_failed",
                    cidh_id=pair["cidh_id"],
                    article_id=pair["article_id"],
                )
                skipped += 1

        await conn.commit()

    log.info(
        "cidh_linking_complete",
        inserted=inserted,
        skipped=skipped,
    )
    return inserted, skipped


async def link_jurisprudence(
    settings: ScraperSettings,
    threshold: float = 0.75,
    top_k: int = 5,
    generate_embeddings: bool = False,
) -> LinkStats:
    """
    Main entry point: link jurisprudence and CIDH cases to articles.

    Steps:
      1. Count existing embeddings
      2. (Optional) Generate missing embeddings
      3. Link jurisprudence → articles via cosine similarity
      4. Link CIDH cases → articles via cosine similarity

    Args:
        settings: Scraper settings (database URL, OpenAI key).
        threshold: Minimum cosine similarity for a link (0-1).
        top_k: Maximum article links per jurisprudence record.
        generate_embeddings: If True, generate missing embeddings first.
    """
    stats = LinkStats()

    async with await psycopg.AsyncConnection.connect(
        settings.database_url
    ) as conn:
        # Step 1: Count existing embeddings
        counts = await _count_embeddings(conn)
        stats.articles_with_embedding = counts["articles_with_emb"]
        stats.juris_total = counts["juris_total"]
        stats.juris_with_embedding = counts["juris_with_emb"]
        stats.cidh_total = counts["cidh_total"]
        stats.cidh_with_embedding = counts["cidh_with_emb"]

        log.info(
            "embedding_status",
            articles=f"{counts['articles_with_emb']}/{counts['articles_total']}",
            jurisprudence=f"{counts['juris_with_emb']}/{counts['juris_total']}",
            cidh=f"{counts['cidh_with_emb']}/{counts['cidh_total']}",
        )

        if counts["articles_with_emb"] == 0:
            log.error("no_article_embeddings — cannot link without article embeddings")
            return stats

        # Step 2: Generate missing embeddings if requested
        if generate_embeddings and settings.openai_api_key:
            embedding_client = EmbeddingClient(settings)

            # Jurisprudence embedding text: rubro + first 2000 chars of texto
            juris_generated = await _generate_missing_embeddings(
                conn,
                embedding_client,
                "jurisprudence",
                "rubro || '. ' || LEFT(texto, 2000)",
            )
            stats.juris_embeddings_generated = juris_generated
            stats.juris_with_embedding += juris_generated

            # CIDH embedding text: case_name + first 1500 chars of summary
            cidh_generated = await _generate_missing_embeddings(
                conn,
                embedding_client,
                "cidh_cases",
                "case_name || '. ' || LEFT(COALESCE(summary, ''), 1500)",
            )
            stats.cidh_embeddings_generated = cidh_generated
            stats.cidh_with_embedding += cidh_generated
        elif generate_embeddings:
            log.warning("skip_embedding_generation — no OPENAI_API_KEY set")

        # Step 3: Link jurisprudence → articles
        if stats.juris_with_embedding > 0:
            inserted, skipped = await _link_jurisprudence_to_articles(
                conn, threshold, top_k
            )
            stats.juris_links_inserted = inserted
            stats.juris_links_skipped = skipped
        else:
            log.warning("skip_jurisprudence_linking — no embeddings available")

        # Step 4: Link CIDH → articles
        if stats.cidh_with_embedding > 0:
            inserted, skipped = await _link_cidh_to_articles(
                conn, threshold, top_k
            )
            stats.cidh_links_inserted = inserted
            stats.cidh_links_skipped = skipped
        else:
            log.warning("skip_cidh_linking — no embeddings available")

    log.info(
        "linking_complete",
        juris_links=stats.juris_links_inserted,
        cidh_links=stats.cidh_links_inserted,
        embeddings_generated=(
            stats.juris_embeddings_generated + stats.cidh_embeddings_generated
        ),
    )
    return stats
