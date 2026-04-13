"""
Pipeline orchestrator that coordinates:
  1. Scraping (via scraper module)
  2. Parsing (via transformer)
  3. Change detection (via diff engine)
  4. Embedding generation (via OpenAI)
  5. Database loading (via loader)
  6. Cross-reference extraction

Two modes:
  - Full scrape: scrape all articles for a code (initial load or refresh)
  - Incremental scrape: only process changed articles
"""

from pathlib import Path

from src.config.codes import CodeConfig
from src.config.settings import ScraperSettings
from src.models.article import ParsedArticle
from src.models.diff import ChangeType
from src.parsers.cross_references import extract_cross_references
from src.parsers.hierarchy import HierarchyMapping, load_hierarchy_mapping
from src.pipeline.alert_generator import ArticleChange, generate_reform_notifications
from src.pipeline.diff import DiffEngine
from src.pipeline.embeddings import EmbeddingClient
from src.pipeline.loader import ArticleLoader, UpsertStats
from src.pipeline.quality import QualityReport, validate_articles
from src.pipeline.transformer import ArticleTransformer
from src.scrapers.congreso_bc import CongresoBcScraper
from src.scrapers.diputados import DiputadosScraper
from src.scrapers.leyes_mx import LeyesMxScraper
from src.scrapers.nom_scraper import NomScraper
from src.scrapers.tijuana_muni import TijuanaMuniScraper
from src.scrapers.bc_muni import BcMuniScraper
from src.utils.logging import get_logger

log = get_logger(__name__)


class ScrapePipeline:
    """Main pipeline controller for scraping legal codes."""

    def __init__(self, settings: ScraperSettings):
        self.settings = settings
        bc_muni = BcMuniScraper(settings)
        self.scraper_registry = {
            "leyes_mx": LeyesMxScraper(settings),
            "congreso_bc": CongresoBcScraper(settings),
            "diputados": DiputadosScraper(settings),
            "nom": NomScraper(settings),
            "tijuana_muni": TijuanaMuniScraper(settings),
            "mexicali_muni": bc_muni,
            "ensenada_muni": bc_muni,
            "tecate_muni": bc_muni,
            "rosarito_muni": bc_muni,
            "san_quintin_muni": bc_muni,
            "san_felipe_muni": bc_muni,
        }
        self.diff_engine = DiffEngine()
        self.embedding_client = (
            EmbeddingClient(settings) if settings.openai_api_key else None
        )
        self.loader = ArticleLoader(settings.database_url)

    async def run(
        self,
        code_config: CodeConfig,
        full: bool = False,
        dry_run: bool = False,
    ) -> UpsertStats:
        """
        Execute the full pipeline for a single legal code.

        Args:
            code_config: Configuration for the legal code to scrape
            full: If True, force full scrape even if articles exist
            dry_run: If True, scrape and parse but don't insert into DB
        """
        log.info(
            "pipeline_start",
            code=code_config.code_id,
            source=code_config.source,
            full=full,
            dry_run=dry_run,
        )

        # Step 1: Load hierarchy mapping
        hierarchy = self._load_hierarchy(code_config)
        transformer = ArticleTransformer(hierarchy_mapping=hierarchy)

        # Step 2: Scrape and transform
        scraper = self.scraper_registry[code_config.source]
        parsed_articles: list[ParsedArticle] = []
        raw_html_content: dict[str, str] = {}  # url -> html for source storage

        async for raw_article in scraper.scrape_all(code_config):
            parsed = transformer.transform(raw_article, code_config)
            parsed_articles.append(parsed)
            # Collect HTML content for source document storage
            if raw_article.source_type == "html" and raw_article.html:
                raw_html_content[raw_article.url] = raw_article.html

        log.info(
            "scrape_complete",
            code=code_config.code_id,
            articles_scraped=len(parsed_articles),
        )

        # Read document classification from scraper if available
        last_classification = getattr(scraper, "last_classification", None)

        # Safety check: detect suspiciously empty scrape results (2.1)
        if not parsed_articles:
            doc_type_info = ""
            if last_classification:
                doc_type_info = (
                    f" Document type: {last_classification.document_type.value}"
                    f" ({last_classification.detail})."
                )
            log.error(
                "scrape_returned_zero_articles",
                code=code_config.code_id,
                source=code_config.source,
                document_type=last_classification.document_type.value if last_classification else "unknown",
            )
            raise RuntimeError(
                f"Scraper returned 0 articles for {code_config.code_id}.{doc_type_info} "
                "Possible causes: scanned PDF without text layer (install tesseract-ocr "
                "on server), HTML error page instead of PDF, corrupt PDF, "
                "PDF format change, download failure, or URL 404. "
                "Skipping this code to prevent data loss."
            )

        # Warn if article count seems abnormally low for a known law
        if (
            code_config.expected_articles > 0
            and len(parsed_articles) < code_config.expected_articles * 0.5
        ):
            log.warning(
                "suspiciously_low_article_count",
                code=code_config.code_id,
                expected=code_config.expected_articles,
                actual=len(parsed_articles),
            )

        # Step 2.5: Data quality validation
        quality_report = validate_articles(code_config.code_id, parsed_articles)

        if dry_run:
            log.info(
                "dry_run_complete",
                articles=len(parsed_articles),
                quality_score=f"{quality_report.score:.1f}",
                sample_article=parsed_articles[0].article_num
                if parsed_articles
                else None,
            )
            return UpsertStats(articles_found=len(parsed_articles))

        # Use a single connection for all DB operations with explicit transaction.
        # psycopg3 connections default to autocommit=False (transactional mode).
        # A single conn.commit() at the end ensures atomicity.
        async with self.loader.connect() as conn:
            # Acquire advisory lock to prevent concurrent scrapes of the same code.
            # Uses try_advisory_lock (non-blocking) to avoid hangs when a
            # previous connection was killed without releasing the lock.
            async with conn.cursor() as lock_cur:
                await lock_cur.execute(
                    "SELECT pg_try_advisory_lock(hashtext(%s))",
                    (code_config.code_id,),
                )
                lock_acquired = (await lock_cur.fetchone())[0]
            if not lock_acquired:
                log.warning(
                    "advisory_lock_busy",
                    code=code_config.code_id,
                    hint="Another scrape may be running for this code. Proceeding without lock.",
                )
            else:
                log.info("advisory_lock_acquired", code=code_config.code_id)

            # Ensure legal_code record exists
            await self.loader.ensure_legal_code(
                code_id=code_config.code_id,
                name=code_config.name,
                jurisdiction=code_config.jurisdiction,
                code_type=code_config.code_type,
                source_url=code_config.toc_url,
                conn=conn,
            )

            # Detect fallback-generated sections and flag the legal code
            is_fallback = parsed_articles and all(
                a.article_num.startswith("SEC-") for a in parsed_articles
            )
            if is_fallback:
                log.info(
                    "fallback_mode_detected",
                    code=code_config.code_id,
                    sections=len(parsed_articles),
                )
                await self.loader.set_legal_code_metadata(
                    code_config.code_id,
                    {"is_structured": False},
                    conn=conn,
                )

            # Create scrape run
            run_id = await self.loader.create_scrape_run(
                code_config.code_id, code_config.source, conn=conn
            )

            try:
                # Step 2.5: Store source documents
                source_doc_id = None
                try:
                    if hasattr(scraper, "raw_pdf_bytes") and scraper.raw_pdf_bytes:
                        # PDF sources: store the full PDF
                        source_doc_id = await self.loader.store_source_document(
                            source_url=code_config.pdf_url or code_config.toc_url,
                            raw_content=scraper.raw_pdf_bytes,
                            source_type="pdf",
                            legal_code_id=code_config.code_id,
                            scrape_run_id=run_id,
                            conn=conn,
                        )
                        for article in parsed_articles:
                            article.source_document_id = source_doc_id
                    elif raw_html_content:
                        # HTML sources: store concatenated HTML
                        combined = "\n".join(raw_html_content.values())
                        source_doc_id = await self.loader.store_source_document(
                            source_url=code_config.toc_url,
                            raw_content=combined.encode("utf-8"),
                            source_type="html",
                            legal_code_id=code_config.code_id,
                            scrape_run_id=run_id,
                            conn=conn,
                        )
                        for article in parsed_articles:
                            article.source_document_id = source_doc_id
                except Exception:
                    log.exception(
                        "source_document_storage_failed",
                        code=code_config.code_id,
                    )

                # Step 3: Diff against existing
                existing_hashes = await self.loader.get_existing_hashes(
                    code_config.code_id, conn=conn
                )
                diffs = self.diff_engine.compute_diffs(
                    parsed_articles, existing_hashes, code_id=code_config.code_id
                )
                summary = self.diff_engine.summary(diffs)
                log.info("diff_complete", code=code_config.code_id, **summary)

                # Step 4: Generate embeddings for new/changed only
                changed_articles = [
                    a
                    for a, d in zip(parsed_articles, diffs)
                    if d.change_type in (ChangeType.ADDED, ChangeType.MODIFIED)
                ]

                if changed_articles and self.embedding_client:
                    log.info(
                        "generating_embeddings",
                        count=len(changed_articles),
                    )
                    embeddings = await self.embedding_client.generate_batch(
                        [a.embedding_text for a in changed_articles]
                    )
                    failed_embeddings = 0
                    for article, emb in zip(changed_articles, embeddings):
                        if emb is not None:
                            article.embedding = emb
                        else:
                            failed_embeddings += 1
                    if failed_embeddings > 0:
                        log.warning(
                            "embedding_failures",
                            code=code_config.code_id,
                            failed=failed_embeddings,
                            total=len(changed_articles),
                        )
                elif changed_articles:
                    log.warning(
                        "skipping_embeddings",
                        reason="no OPENAI_API_KEY configured",
                        count=len(changed_articles),
                    )

                # Step 5: Upsert
                stats = await self.loader.upsert_articles(
                    code_config.code_id, parsed_articles, diffs, run_id, conn=conn
                )

                # Step 5.5: Generate reform notifications
                # Quick check: skip if no one follows this law (avoids extra connection)
                if stats.articles_inserted > 0 or stats.articles_updated > 0:
                    try:
                        async with conn.cursor() as notif_cur:
                            await notif_cur.execute(
                                "SELECT EXISTS(SELECT 1 FROM user_follows WHERE code_id = %s LIMIT 1)",
                                (code_config.code_id,),
                            )
                            has_followers = (await notif_cur.fetchone())[0]

                        if has_followers:
                            alert_changes = [
                                ArticleChange(
                                    article_num=a.article_num,
                                    change_type=d.change_type.value,
                                )
                                for a, d in zip(parsed_articles, diffs)
                                if d.change_type in (ChangeType.ADDED, ChangeType.MODIFIED)
                            ]
                            notif_count = await generate_reform_notifications(
                                conninfo=self.settings.database_url,
                                code_id=code_config.code_id,
                                code_name=code_config.name,
                                changes=alert_changes,
                            )
                            if notif_count > 0:
                                log.info(
                                    "notifications_generated",
                                    code=code_config.code_id,
                                    count=notif_count,
                                )
                        else:
                            log.debug(
                                "notifications_skipped_no_followers",
                                code=code_config.code_id,
                            )
                    except Exception as notif_err:
                        log.exception(
                            "notifications_failed",
                            code=code_config.code_id,
                        )
                        # Store failed notifications in DLQ for retry
                        try:
                            for a, d in zip(parsed_articles, diffs):
                                if d.change_type in (ChangeType.ADDED, ChangeType.MODIFIED):
                                    await self.loader.store_notification_failure(
                                        code_id=code_config.code_id,
                                        article_num=a.article_num,
                                        change_type=d.change_type.value,
                                        error_message=str(notif_err),
                                        conn=conn,
                                    )
                            log.info(
                                "notification_failures_saved_to_dlq",
                                code=code_config.code_id,
                            )
                        except Exception:
                            log.exception(
                                "notification_dlq_save_failed",
                                code=code_config.code_id,
                            )

                # Step 6: Cross-references
                known_nums = {a.article_num for a in parsed_articles}
                all_refs = []
                for article in parsed_articles:
                    refs = extract_cross_references(article, known_nums)
                    all_refs.extend(refs)

                if all_refs:
                    await self.loader.upsert_relations(
                        code_config.code_id, all_refs, conn=conn
                    )
                    log.info(
                        "cross_references_complete",
                        code=code_config.code_id,
                        refs=len(all_refs),
                    )

                # Step 7: Finalize — store metadata and complete
                scrape_metadata = {
                    "quality_score": quality_report.score,
                    "is_fallback": is_fallback,
                    "cross_refs": len(all_refs),
                    "embedding_failures": sum(
                        1 for a in changed_articles if a.embedding is None
                    ) if changed_articles else 0,
                }
                if last_classification:
                    scrape_metadata["document_type"] = last_classification.document_type.value
                    scrape_metadata["text_pages"] = last_classification.text_pages
                    scrape_metadata["image_only_pages"] = last_classification.image_only_pages
                await self.loader.store_scrape_metadata(
                    run_id, scrape_metadata, conn=conn
                )
                await self.loader.complete_scrape_run(run_id, stats, conn=conn)
                # Use reform_date from first article (all share the same per-PDF date)
                reform_date = next(
                    (a.reform_date for a in parsed_articles if a.reform_date),
                    None,
                )
                await self.loader.update_legal_code_stats(
                    code_config.code_id, len(parsed_articles),
                    reform_date=reform_date, conn=conn,
                )

                # Commit the entire transaction atomically
                await conn.commit()

                stats.quality_score = quality_report.score

                log.info(
                    "pipeline_complete",
                    code=code_config.code_id,
                    inserted=stats.articles_inserted,
                    updated=stats.articles_updated,
                    unchanged=stats.articles_unchanged,
                    errors=stats.errors_count,
                    quality_score=f"{quality_report.score:.1f}",
                )
                return stats

            except Exception as e:
                log.exception("pipeline_failed", code=code_config.code_id)
                await conn.rollback()
                # Use a separate connection to record the failure
                # since the main transaction was rolled back
                async with self.loader.connect() as fail_conn:
                    await self.loader.fail_scrape_run(run_id, str(e), conn=fail_conn)
                    await fail_conn.commit()
                raise

    def _load_hierarchy(self, code_config: CodeConfig) -> HierarchyMapping | None:
        """Load hierarchy mapping file if it exists."""
        # PDF sources extract hierarchy inline, no mapping file needed
        if code_config.source in (
            "congreso_bc", "diputados", "nom", "tijuana_muni",
            "mexicali_muni", "ensenada_muni", "tecate_muni",
            "rosarito_muni", "san_quintin_muni", "san_felipe_muni",
        ):
            return None

        hierarchy_file = (
            Path(__file__).parent.parent
            / "config"
            / f"hierarchy_{code_config.code_id}.yaml"
        )
        if hierarchy_file.exists():
            log.info(
                "hierarchy_loaded",
                code=code_config.code_id,
                file=str(hierarchy_file),
            )
            return load_hierarchy_mapping(hierarchy_file)

        log.warning(
            "no_hierarchy_mapping",
            code=code_config.code_id,
            expected=str(hierarchy_file),
        )
        return None

    async def close(self) -> None:
        """Clean up resources."""
        for scraper in self.scraper_registry.values():
            if hasattr(scraper, "close"):
                await scraper.close()
