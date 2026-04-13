"""
Pipeline orchestrator for jurisprudence and CIDH case scraping.

Separate from the article pipeline — different sources, models, and flow.
Reuses: HttpClient, Settings, EmbeddingClient, logging.
"""

from src.config.settings import ScraperSettings
from src.models.jurisprudence import ParsedCidhCase, ParsedTesis
from src.pipeline.embeddings import EmbeddingClient
from src.pipeline.juris_loader import (
    CidhUpsertStats,
    JurisprudenceLoader,
    TesisUpsertStats,
)
from src.scrapers.cidh_scraper import CidhScraper
from src.scrapers.sjf_scraper import SjfScraper
from src.utils.logging import get_logger

log = get_logger(__name__)


class JurisprudencePipeline:
    """Pipeline for scraping jurisprudence and CIDH cases."""

    def __init__(self, settings: ScraperSettings):
        self.settings = settings
        self.cidh_scraper = CidhScraper(settings)
        self.sjf_scraper = SjfScraper(settings)
        self.loader = JurisprudenceLoader(settings.database_url)
        self.embedding_client = (
            EmbeddingClient(settings) if settings.openai_api_key else None
        )

    async def run_sjf(
        self,
        materias: list[str] | None = None,
        epocas: list[str] | None = None,
        max_tesis: int = 0,
        batch_size: int = 500,
        skip_embeddings: bool = False,
        dry_run: bool = False,
    ) -> TesisUpsertStats:
        """
        Full SJF pipeline: scrape → diff → embed → upsert (in batches).

        Args:
            materias: Materia filter. Defaults to SJF defaults.
            epocas: Época filter. Defaults to DEFAULT_EPOCAS (9na-12va).
            max_tesis: Maximum tesis to scrape (0 = unlimited).
            batch_size: Process and commit in batches of this size.
            skip_embeddings: Skip embedding generation even if API key available.
            dry_run: If True, scrape but don't insert into DB.
        """
        log.info(
            "sjf_pipeline_start",
            materias=materias,
            epocas=epocas,
            max_tesis=max_tesis,
            batch_size=batch_size,
            dry_run=dry_run,
        )

        total_stats = TesisUpsertStats()
        batch: list[ParsedTesis] = []
        batch_num = 0

        async for tesis in self.sjf_scraper.scrape_tesis(
            materias=materias, epocas=epocas, max_tesis=max_tesis
        ):
            batch.append(tesis)
            total_stats.tesis_found += 1

            if len(batch) >= batch_size:
                batch_num += 1
                batch_stats = await self._process_sjf_batch(
                    batch, batch_num, skip_embeddings, dry_run
                )
                self._merge_stats(total_stats, batch_stats)
                batch = []

        # Process remaining
        if batch:
            batch_num += 1
            batch_stats = await self._process_sjf_batch(
                batch, batch_num, skip_embeddings, dry_run
            )
            self._merge_stats(total_stats, batch_stats)

        if total_stats.tesis_found == 0:
            log.warning("sjf_no_tesis_found", materias=materias, epocas=epocas)

        log.info(
            "sjf_pipeline_complete",
            found=total_stats.tesis_found,
            inserted=total_stats.tesis_inserted,
            updated=total_stats.tesis_updated,
            unchanged=total_stats.tesis_unchanged,
            errors=total_stats.errors_count,
        )
        return total_stats

    async def run_sjf_incremental(
        self,
        materias: list[str] | None = None,
        epocas: list[str] | None = None,
        batch_size: int = 500,
        skip_embeddings: bool = False,
        dry_run: bool = False,
    ) -> TesisUpsertStats:
        """
        Incremental SJF pipeline: only fetch and process new tesis.

        Loads existing registro_digital IDs from DB, then scrapes until
        consecutive known tesis are found (indicating we've caught up).

        Args:
            materias: Materia filter.
            epocas: Época filter.
            batch_size: Process and commit in batches of this size.
            skip_embeddings: Skip embedding generation.
            dry_run: If True, scrape but don't insert into DB.
        """
        log.info(
            "sjf_incremental_start",
            materias=materias,
            epocas=epocas,
            dry_run=dry_run,
        )

        # Load known IDs
        known_ids = await self.loader.get_existing_registro_digitals()
        log.info("sjf_incremental_known_ids", count=len(known_ids))

        total_stats = TesisUpsertStats()
        batch: list[ParsedTesis] = []
        batch_num = 0

        async for tesis in self.sjf_scraper.scrape_tesis_incremental(
            known_ids=known_ids, materias=materias, epocas=epocas
        ):
            batch.append(tesis)
            total_stats.tesis_found += 1

            if len(batch) >= batch_size:
                batch_num += 1
                batch_stats = await self._process_sjf_batch(
                    batch, batch_num, skip_embeddings, dry_run
                )
                self._merge_stats(total_stats, batch_stats)
                batch = []

        if batch:
            batch_num += 1
            batch_stats = await self._process_sjf_batch(
                batch, batch_num, skip_embeddings, dry_run
            )
            self._merge_stats(total_stats, batch_stats)

        log.info(
            "sjf_incremental_complete",
            found=total_stats.tesis_found,
            inserted=total_stats.tesis_inserted,
            updated=total_stats.tesis_updated,
            unchanged=total_stats.tesis_unchanged,
            errors=total_stats.errors_count,
        )
        return total_stats

    async def _process_sjf_batch(
        self,
        batch: list[ParsedTesis],
        batch_num: int,
        skip_embeddings: bool,
        dry_run: bool,
    ) -> TesisUpsertStats:
        """Process a single batch: diff → embed → upsert."""
        log.info("sjf_batch_start", batch_num=batch_num, size=len(batch))

        if dry_run:
            log.info("sjf_batch_dry_run", batch_num=batch_num, size=len(batch))
            return TesisUpsertStats(tesis_found=len(batch))

        # Diff
        existing_hashes = await self.loader.get_existing_tesis_hashes()
        new_tesis = [
            t for t in batch
            if existing_hashes.get(t.registro_digital) != t.content_hash
        ]

        log.info(
            "sjf_batch_diff",
            batch_num=batch_num,
            total=len(batch),
            new_or_changed=len(new_tesis),
        )

        # Embed
        if new_tesis and self.embedding_client and not skip_embeddings:
            log.info("sjf_batch_embedding", batch_num=batch_num, count=len(new_tesis))
            texts = [t.embedding_text for t in new_tesis]
            embeddings = await self.embedding_client.generate_batch(texts)
            for tesis, emb in zip(new_tesis, embeddings):
                tesis.embedding = emb
        elif new_tesis and not skip_embeddings:
            log.warning(
                "sjf_skipping_embeddings",
                reason="no OPENAI_API_KEY",
                count=len(new_tesis),
            )

        # Upsert
        async with self.loader.connect() as conn:
            stats = await self.loader.upsert_tesis(batch, conn=conn)

        log.info(
            "sjf_batch_complete",
            batch_num=batch_num,
            inserted=stats.tesis_inserted,
            updated=stats.tesis_updated,
            unchanged=stats.tesis_unchanged,
        )
        return stats

    @staticmethod
    def _merge_stats(total: TesisUpsertStats, batch: TesisUpsertStats) -> None:
        """Merge batch stats into total accumulator (tesis_found already tracked)."""
        total.tesis_inserted += batch.tesis_inserted
        total.tesis_updated += batch.tesis_updated
        total.tesis_unchanged += batch.tesis_unchanged
        total.errors_count += batch.errors_count

    async def run_cidh(
        self,
        countries: list[str] | None = None,
        dry_run: bool = False,
    ) -> CidhUpsertStats:
        """
        Full CIDH pipeline: scrape → embed → upsert.

        Args:
            countries: Country filter. Defaults to ["México"]. Pass empty list for all countries.
            dry_run: If True, scrape but don't insert into DB.
        """
        if countries is None:
            countries = ["México"]

        # Empty list = no filter (all countries)
        filter_countries = countries if countries else None
        log.info("cidh_pipeline_start", countries=countries or ["all"], dry_run=dry_run)

        # Step 1: Scrape
        cases: list[ParsedCidhCase] = []
        async for case in self.cidh_scraper.scrape_cases(filter_countries):
            cases.append(case)

        log.info("cidh_scrape_complete", cases_scraped=len(cases))

        if not cases:
            log.warning("cidh_no_cases_found", countries=countries)
            return CidhUpsertStats()

        if dry_run:
            log.info(
                "cidh_dry_run_complete",
                cases=len(cases),
                sample=cases[0].case_name if cases else None,
            )
            return CidhUpsertStats(cases_found=len(cases))

        # Step 2: Diff against existing hashes
        existing_hashes = await self.loader.get_existing_cidh_hashes()
        new_cases = [
            c for c in cases
            if existing_hashes.get(c.case_name) != c.content_hash
        ]

        log.info(
            "cidh_diff_complete",
            total=len(cases),
            new_or_changed=len(new_cases),
            unchanged=len(cases) - len(new_cases),
        )

        # Step 3: Generate embeddings for new/changed cases
        if new_cases and self.embedding_client:
            log.info("cidh_generating_embeddings", count=len(new_cases))
            texts = [c.embedding_text for c in new_cases]
            embeddings = await self.embedding_client.generate_batch(texts)
            for case, emb in zip(new_cases, embeddings):
                case.embedding = emb
        elif new_cases:
            log.warning(
                "cidh_skipping_embeddings",
                reason="no OPENAI_API_KEY",
                count=len(new_cases),
            )

        # Step 4: Upsert (with connection reuse)
        async with self.loader.connect() as conn:
            stats = await self.loader.upsert_cidh_cases(cases, conn=conn)

        log.info(
            "cidh_pipeline_complete",
            inserted=stats.cases_inserted,
            updated=stats.cases_updated,
            unchanged=stats.cases_unchanged,
            errors=stats.errors_count,
        )
        return stats

    async def close(self) -> None:
        await self.cidh_scraper.close()
        await self.sjf_scraper.close()
