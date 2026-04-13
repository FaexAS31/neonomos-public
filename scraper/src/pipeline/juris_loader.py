"""
Database loader for jurisprudence (SCJN tesis) and CIDH cases.

Uses psycopg3 async, same pattern as ArticleLoader.
Now accepts external connections for connection reuse and
creates version records for content changes.
"""

import json
from contextlib import asynccontextmanager
from dataclasses import dataclass
from typing import AsyncIterator

import psycopg
from psycopg.rows import dict_row

from src.models.jurisprudence import ParsedCidhCase, ParsedTesis
from src.utils.logging import get_logger

log = get_logger(__name__)


@dataclass
class CidhUpsertStats:
    cases_found: int = 0
    cases_inserted: int = 0
    cases_updated: int = 0
    cases_unchanged: int = 0
    errors_count: int = 0


@dataclass
class TesisUpsertStats:
    tesis_found: int = 0
    tesis_inserted: int = 0
    tesis_updated: int = 0
    tesis_unchanged: int = 0
    errors_count: int = 0


class JurisprudenceLoader:
    """PostgreSQL loader for jurisprudence and CIDH cases."""

    def __init__(self, conninfo: str):
        self.conninfo = conninfo

    @asynccontextmanager
    async def connect(self) -> AsyncIterator[psycopg.AsyncConnection]:
        """Create a managed async connection with no statement timeout."""
        async with await psycopg.AsyncConnection.connect(
            self.conninfo,
            keepalives=1,
            keepalives_idle=30,
            keepalives_interval=10,
            keepalives_count=3,
        ) as conn:
            await conn.execute("SET statement_timeout = 0")
            yield conn

    async def get_existing_cidh_hashes(
        self, conn: psycopg.AsyncConnection | None = None
    ) -> dict[str, str]:
        """Returns {case_name: content_hash} for all CIDH cases."""
        async def _run(c: psycopg.AsyncConnection) -> dict[str, str]:
            async with c.cursor(row_factory=dict_row) as cur:
                await cur.execute(
                    "SELECT case_name, content_hash FROM cidh_cases"
                )
                rows = await cur.fetchall()
                return {row["case_name"]: row["content_hash"] for row in rows}

        if conn:
            return await _run(conn)
        async with self.connect() as c:
            return await _run(c)

    async def upsert_cidh_cases(
        self,
        cases: list[ParsedCidhCase],
        conn: psycopg.AsyncConnection | None = None,
    ) -> CidhUpsertStats:
        """Upsert CIDH cases using ON CONFLICT."""
        stats = CidhUpsertStats(cases_found=len(cases))

        async def _run(c: psycopg.AsyncConnection) -> None:
            existing_hashes = await self.get_existing_cidh_hashes(c)

            async with c.cursor() as cur:
                for case in cases:
                    existing_hash = existing_hashes.get(case.case_name)
                    if existing_hash == case.content_hash:
                        stats.cases_unchanged += 1
                        # Touch last_verified_at for unchanged cases
                        await cur.execute(
                            "UPDATE cidh_cases SET last_verified_at = now() WHERE case_name = %s",
                            (case.case_name,),
                        )
                        continue

                    try:
                        await cur.execute("SAVEPOINT cidh_sp")

                        await cur.execute(
                            """
                            INSERT INTO cidh_cases (
                                id, case_name, case_number, country,
                                decision_date, case_type, summary, full_text,
                                source_url, content_hash, last_verified_at
                            )
                            VALUES (
                                gen_random_uuid(), %(case_name)s, %(case_number)s,
                                %(country)s, %(decision_date)s, %(case_type)s,
                                %(summary)s, %(full_text)s, %(source_url)s,
                                %(content_hash)s, now()
                            )
                            ON CONFLICT (case_name) DO UPDATE SET
                                case_number = EXCLUDED.case_number,
                                country = EXCLUDED.country,
                                decision_date = EXCLUDED.decision_date,
                                case_type = EXCLUDED.case_type,
                                summary = EXCLUDED.summary,
                                full_text = EXCLUDED.full_text,
                                source_url = EXCLUDED.source_url,
                                content_hash = EXCLUDED.content_hash,
                                last_verified_at = now(),
                                updated_at = now()
                            RETURNING id
                            """,
                            {
                                "case_name": case.case_name,
                                "case_number": case.case_number,
                                "country": case.country,
                                "decision_date": case.decision_date,
                                "case_type": case.case_type,
                                "summary": case.summary,
                                "full_text": case.full_text,
                                "source_url": case.source_url,
                                "content_hash": case.content_hash,
                            },
                        )

                        row = await cur.fetchone()
                        case_id = row[0]

                        # Set embedding via raw SQL (vector type)
                        if case.embedding:
                            embedding_str = (
                                f"[{','.join(str(x) for x in case.embedding)}]"
                            )
                            await cur.execute(
                                "UPDATE cidh_cases SET embedding = %s::vector WHERE id = %s",
                                (embedding_str, case_id),
                            )

                        await cur.execute("RELEASE SAVEPOINT cidh_sp")

                        if existing_hash is None:
                            stats.cases_inserted += 1
                        else:
                            stats.cases_updated += 1

                    except Exception as e:
                        await cur.execute("ROLLBACK TO SAVEPOINT cidh_sp")
                        log.error(
                            "cidh_upsert_error",
                            case_name=case.case_name,
                            error=str(e),
                        )
                        stats.errors_count += 1

            await c.commit()

        if conn:
            await _run(conn)
        else:
            async with self.connect() as c:
                await _run(c)

        log.info(
            "cidh_upsert_complete",
            found=stats.cases_found,
            inserted=stats.cases_inserted,
            updated=stats.cases_updated,
            unchanged=stats.cases_unchanged,
            errors=stats.errors_count,
        )
        return stats

    async def get_existing_registro_digitals(
        self, conn: psycopg.AsyncConnection | None = None
    ) -> set[str]:
        """Returns set of all registro_digital values. Lighter than loading hashes."""
        async def _run(c: psycopg.AsyncConnection) -> set[str]:
            async with c.cursor() as cur:
                await cur.execute(
                    "SELECT registro_digital FROM jurisprudence"
                )
                rows = await cur.fetchall()
                return {row[0] for row in rows}

        if conn:
            return await _run(conn)
        async with self.connect() as c:
            return await _run(c)

    async def get_existing_tesis_hashes(
        self, conn: psycopg.AsyncConnection | None = None
    ) -> dict[str, str]:
        """Returns {registro_digital: content_hash} for all tesis."""
        async def _run(c: psycopg.AsyncConnection) -> dict[str, str]:
            async with c.cursor(row_factory=dict_row) as cur:
                await cur.execute(
                    "SELECT registro_digital, content_hash FROM jurisprudence"
                )
                rows = await cur.fetchall()
                return {
                    row["registro_digital"]: row["content_hash"]
                    for row in rows
                }

        if conn:
            return await _run(conn)
        async with self.connect() as c:
            return await _run(c)

    async def _get_next_juris_version(self, cur, jurisprudence_id: str) -> int:
        """Get next version number for a jurisprudence record.

        Note: No FOR UPDATE needed — jurisprudence upserts run single-threaded
        and FOR UPDATE is not allowed with aggregate functions in PostgreSQL.
        """
        await cur.execute(
            """
            SELECT COALESCE(MAX(version_number), 0) + 1
            FROM jurisprudence_versions WHERE jurisprudence_id = %s
            """,
            (jurisprudence_id,),
        )
        row = await cur.fetchone()
        return row[0]

    async def upsert_tesis(
        self,
        tesis_list: list[ParsedTesis],
        conn: psycopg.AsyncConnection | None = None,
        commit_every: int = 0,
    ) -> TesisUpsertStats:
        """Upsert SCJN tesis with versioning support.

        Args:
            tesis_list: Tesis to upsert.
            conn: Optional existing connection.
            commit_every: Commit every N records (0 = commit at end only).
        """
        stats = TesisUpsertStats(tesis_found=len(tesis_list))

        async def _run(c: psycopg.AsyncConnection) -> None:
            existing_hashes = await self.get_existing_tesis_hashes(c)
            processed = 0

            async with c.cursor() as cur:
                for tesis in tesis_list:
                    existing_hash = existing_hashes.get(tesis.registro_digital)
                    if existing_hash == tesis.content_hash:
                        stats.tesis_unchanged += 1
                        # Touch last_verified_at for unchanged tesis
                        await cur.execute(
                            "UPDATE jurisprudence SET last_verified_at = now() WHERE registro_digital = %s",
                            (tesis.registro_digital,),
                        )
                        continue

                    is_update = existing_hash is not None

                    try:
                        # Savepoint so one failure doesn't abort the whole batch
                        await cur.execute("SAVEPOINT tesis_sp")

                        await cur.execute(
                            """
                            INSERT INTO jurisprudence (
                                id, registro_digital, tipo, epoca, instancia,
                                materia, tesis_num, rubro, texto, precedentes,
                                source_url, content_hash, last_verified_at
                            )
                            VALUES (
                                gen_random_uuid(), %(registro_digital)s, %(tipo)s,
                                %(epoca)s, %(instancia)s, %(materia)s,
                                %(tesis_num)s, %(rubro)s, %(texto)s,
                                %(precedentes)s, %(source_url)s, %(content_hash)s,
                                now()
                            )
                            ON CONFLICT (registro_digital) DO UPDATE SET
                                tipo = EXCLUDED.tipo,
                                epoca = EXCLUDED.epoca,
                                instancia = EXCLUDED.instancia,
                                materia = EXCLUDED.materia,
                                tesis_num = EXCLUDED.tesis_num,
                                rubro = EXCLUDED.rubro,
                                texto = EXCLUDED.texto,
                                precedentes = EXCLUDED.precedentes,
                                source_url = EXCLUDED.source_url,
                                content_hash = EXCLUDED.content_hash,
                                last_verified_at = now(),
                                updated_at = now()
                            RETURNING id
                            """,
                            {
                                "registro_digital": tesis.registro_digital,
                                "tipo": tesis.tipo,
                                "epoca": tesis.epoca,
                                "instancia": tesis.instancia,
                                "materia": tesis.materia,
                                "tesis_num": tesis.tesis_num,
                                "rubro": tesis.rubro,
                                "texto": tesis.texto,
                                "precedentes": tesis.precedentes,
                                "source_url": tesis.source_url,
                                "content_hash": tesis.content_hash,
                            },
                        )

                        row = await cur.fetchone()
                        tesis_id = row[0]

                        if tesis.embedding:
                            embedding_str = (
                                f"[{','.join(str(x) for x in tesis.embedding)}]"
                            )
                            await cur.execute(
                                "UPDATE jurisprudence SET embedding = %s::vector WHERE id = %s",
                                (embedding_str, tesis_id),
                            )

                        # Create version record for new and updated tesis
                        version_num = await self._get_next_juris_version(cur, tesis_id)
                        changed_fields = None
                        if is_update:
                            # We don't have old content here, so just note it changed
                            changed_fields = json.dumps(["rubro", "texto", "precedentes"])
                        await cur.execute(
                            """
                            INSERT INTO jurisprudence_versions (
                                id, jurisprudence_id, content_hash, rubro,
                                texto, precedentes, changed_fields, version_number
                            )
                            VALUES (gen_random_uuid(), %s, %s, %s, %s, %s, %s, %s)
                            """,
                            (
                                tesis_id,
                                tesis.content_hash,
                                tesis.rubro,
                                tesis.texto,
                                tesis.precedentes,
                                changed_fields,
                                version_num,
                            ),
                        )

                        await cur.execute("RELEASE SAVEPOINT tesis_sp")

                        if not is_update:
                            stats.tesis_inserted += 1
                        else:
                            stats.tesis_updated += 1

                    except Exception as e:
                        await cur.execute("ROLLBACK TO SAVEPOINT tesis_sp")
                        log.error(
                            "tesis_upsert_error",
                            registro=tesis.registro_digital,
                            error=str(e),
                        )
                        stats.errors_count += 1

                    processed += 1
                    if commit_every > 0 and processed % commit_every == 0:
                        await c.commit()
                        log.info(
                            "tesis_batch_committed",
                            processed=processed,
                            total=len(tesis_list),
                        )

            await c.commit()

        if conn:
            await _run(conn)
        else:
            async with self.connect() as c:
                await _run(c)

        log.info(
            "tesis_upsert_complete",
            found=stats.tesis_found,
            inserted=stats.tesis_inserted,
            updated=stats.tesis_updated,
            unchanged=stats.tesis_unchanged,
            errors=stats.errors_count,
        )
        return stats
