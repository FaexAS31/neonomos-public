"""
Generate reform notifications for users following laws/articles.

Called by the orchestrator after upsert_articles() when changes are detected.
Uses psycopg3 (async) consistent with the rest of the scraper pipeline.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass

import psycopg
from psycopg.rows import dict_row
import structlog

logger = structlog.get_logger()


@dataclass
class ArticleChange:
    article_num: str
    change_type: str  # "added" | "modified"


async def generate_reform_notifications(
    conninfo: str,
    code_id: str,
    code_name: str,
    changes: list[ArticleChange],
) -> int:
    """
    For each change, find users following this law or specific article,
    then create grouped notifications (one per user per scrape run).

    Returns the count of notifications created.
    """
    if not changes:
        return 0

    async with await psycopg.AsyncConnection.connect(conninfo) as conn:
        async with conn.cursor(row_factory=dict_row) as cur:
            # 1. Find users following this law (code_id, article_id IS NULL)
            await cur.execute(
                "SELECT DISTINCT user_id FROM user_follows WHERE code_id = %s AND article_id IS NULL",
                (code_id,),
            )
            law_followers = await cur.fetchall()
            law_follower_ids = {str(row["user_id"]) for row in law_followers}

            # 2. Resolve article_nums to IDs, then find article-specific followers
            changed_nums = [c.article_num for c in changes]
            article_follower_map: dict[str, set[str]] = {}
            if changed_nums:
                await cur.execute(
                    """
                    SELECT uf.user_id, uf.article_id
                    FROM user_follows uf
                    JOIN articles a ON a.id = uf.article_id
                    WHERE a.code_id = %s AND a.article_num = ANY(%s)
                    """,
                    (code_id, changed_nums),
                )
                article_followers = await cur.fetchall()
                for row in article_followers:
                    user_id = str(row["user_id"])
                    article_follower_map.setdefault(user_id, set()).add(
                        str(row["article_id"])
                    )

        # 3. Collect all affected user IDs
        all_user_ids = law_follower_ids | set(article_follower_map.keys())
        if not all_user_ids:
            logger.info(
                "alert_generator.no_followers",
                code_id=code_id,
                changes=len(changes),
            )
            return 0

        # 4. Build one notification per user (grouped)
        modified = [c for c in changes if c.change_type == "modified"]
        added = [c for c in changes if c.change_type == "added"]

        body_parts = []
        if modified:
            nums = ", ".join(f"Art. {c.article_num}" for c in modified[:5])
            suffix = f" y {len(modified) - 5} mas" if len(modified) > 5 else ""
            body_parts.append(f"Modificados: {nums}{suffix}")
        if added:
            nums = ", ".join(f"Art. {c.article_num}" for c in added[:5])
            suffix = f" y {len(added) - 5} mas" if len(added) > 5 else ""
            body_parts.append(f"Nuevos: {nums}{suffix}")

        title = f"Reforma detectada — {code_name}"
        body = ". ".join(body_parts) if body_parts else f"{len(changes)} cambios detectados"
        link = "/app/cambios"

        # 5. Insert notifications in batch
        async with conn.cursor() as cur:
            count = 0
            for user_id in all_user_ids:
                notif_id = str(uuid.uuid4())
                await cur.execute(
                    """
                    INSERT INTO notifications (id, user_id, type, title, body, link, metadata)
                    SELECT %s, %s, %s, %s, %s, %s, jsonb_build_object('code_id', %s)
                    WHERE NOT EXISTS (
                        SELECT 1 FROM notifications
                        WHERE user_id = %s AND type = 'reform'
                          AND metadata->>'code_id' = %s
                          AND created_at > now() - interval '24 hours'
                    )
                    """,
                    (notif_id, user_id, "reform", title, body, link, code_id, user_id, code_id),
                )
                if cur.rowcount and cur.rowcount > 0:
                    count += 1

            await conn.commit()

    logger.info(
        "alert_generator.created",
        code_id=code_id,
        notifications=count,
        users=len(all_user_ids),
        changes=len(changes),
    )

    return count
