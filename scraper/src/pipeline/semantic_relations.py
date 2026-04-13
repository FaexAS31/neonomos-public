"""
Discover semantic similarity relations between articles using pgvector embeddings.

For each article in a code, finds the top-K most similar articles by cosine distance
and inserts them as relation_type='similitud', discovery_method='semantic'.

Usage via CLI:
  jm-scrape semantic --code-id penal_bc --threshold 0.82
"""

import psycopg
from psycopg.rows import dict_row

from src.utils.logging import get_logger

log = get_logger(__name__)


async def discover_semantic_relations(
    conninfo: str,
    code_id: str,
    threshold: float = 0.82,
    top_k: int = 5,
) -> int:
    """
    Discover semantic similarity relations for all articles in a code.

    Uses pgvector CROSS JOIN LATERAL to find top-K nearest neighbors
    per article. Only inserts pairs above the similarity threshold.

    Returns the number of new relations inserted.
    """
    log.info(
        "semantic_discovery_start",
        code_id=code_id,
        threshold=threshold,
        top_k=top_k,
    )

    count = 0
    async with await psycopg.AsyncConnection.connect(conninfo) as conn:
        async with conn.cursor(row_factory=dict_row) as cur:
            # Find all semantic neighbor pairs above threshold
            await cur.execute(
                """
                SELECT
                    a.id AS source_id,
                    neighbor.id AS target_id,
                    1 - (a.embedding <=> neighbor.embedding) AS similarity
                FROM articles a
                CROSS JOIN LATERAL (
                    SELECT b.id, b.embedding
                    FROM articles b
                    WHERE b.code_id = a.code_id
                      AND b.id != a.id
                      AND b.embedding IS NOT NULL
                    ORDER BY a.embedding <=> b.embedding
                    LIMIT %s
                ) neighbor
                WHERE a.code_id = %s
                  AND a.embedding IS NOT NULL
                  AND 1 - (a.embedding <=> neighbor.embedding) >= %s
                """,
                (top_k, code_id, threshold),
            )
            pairs = await cur.fetchall()

        log.info("semantic_pairs_found", code_id=code_id, total_pairs=len(pairs))

        # Batch insert, skip duplicates via ON CONFLICT
        async with conn.cursor() as cur:
            if pairs:
                params_list = [
                    (
                        pair["source_id"],
                        pair["target_id"],
                        "similitud",
                        "semantic",
                        round(pair["similarity"], 4),
                        round(pair["similarity"], 4),
                    )
                    for pair in pairs
                ]
                await cur.executemany(
                    """
                    INSERT INTO article_relations (
                        id, source_article_id, target_article_id,
                        relation_type, discovery_method, weight, confidence, category
                    )
                    VALUES (gen_random_uuid(), %s, %s, %s, %s, %s, %s, NULL)
                    ON CONFLICT (source_article_id, target_article_id, relation_type, discovery_method)
                    DO NOTHING
                    """,
                    params_list,
                )
                count = len(params_list)

            await conn.commit()

    log.info("semantic_discovery_complete", code_id=code_id, inserted=count)
    return count
