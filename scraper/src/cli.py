"""
CLI interface for the Neonomos legal scraper.

Usage:
  # Full scrape of a specific code
  jm-scrape run --code penal_bc --full

  # Incremental scrape (only changed articles)
  jm-scrape run --code penal_bc

  # Scrape all codes for a jurisdiction
  jm-scrape run --jurisdiction bc

  # Check for reforms without scraping
  jm-scrape check --code penal_bc

  # List configured codes
  jm-scrape list

  # Dry run (scrape and parse but don't insert)
  jm-scrape run --code penal_bc --dry-run

  # Discover laws from official sources
  jm-scrape discover --source congreso_bc --output src/config/codes_congreso_bc.yaml
  jm-scrape discover --source diputados --output src/config/codes_diputados.yaml
  jm-scrape discover --source reglamentos --output src/config/codes_reglamentos.yaml
  jm-scrape discover --source tijuana --output src/config/codes_tijuana.yaml
"""

import asyncio
import os

import click

from pathlib import Path

from src.config.codes import load_all_codes
from src.config.settings import ScraperSettings
from src.monitoring.change_detector import ChangeDetector
from src.monitoring.notifier import Notifier
from src.pipeline.loader import ArticleLoader
from src.pipeline.orchestrator import ScrapePipeline
from src.pipeline.juris_pipeline import JurisprudencePipeline
from src.pipeline.juris_linker import link_jurisprudence
from src.pipeline.semantic_relations import discover_semantic_relations
from src.scrapers.discovery import LawDiscovery
from src.pipeline.ingestion_report import IngestionReport
from src.utils.http import HttpClient
from src.utils.logging import setup_logging, get_logger

log = get_logger(__name__)


def _init_sentry() -> None:
    """Initialize Sentry error tracking if SENTRY_DSN is set."""
    dsn = os.environ.get("SENTRY_DSN")
    if not dsn:
        return
    try:
        import sentry_sdk
        sentry_sdk.init(dsn=dsn, traces_sample_rate=0.1)
        log.info("sentry_initialized")
    except ImportError:
        log.warning("sentry_sdk_not_installed", hint="pip install sentry-sdk")


@click.group()
@click.option("--verbose", "-v", is_flag=True, help="Enable debug logging")
def main(verbose: bool):
    """Neonomos Legal Scraper"""
    setup_logging(level="DEBUG" if verbose else "INFO")
    _init_sentry()


@main.command()
@click.option("--code", help="Code ID (e.g., penal_bc)")
@click.option("--jurisdiction", help="Jurisdiction (e.g., bc)")
@click.option("--full", is_flag=True, help="Force full scrape")
@click.option("--dry-run", is_flag=True, help="Parse but don't insert into DB")
def run(code: str | None, jurisdiction: str | None, full: bool, dry_run: bool):
    """Run scraper for a code or jurisdiction."""
    asyncio.run(_run(code, jurisdiction, full, dry_run))


@main.command()
@click.option("--code", required=True, help="Code ID to check")
def check(code: str):
    """Check for reforms without scraping."""
    asyncio.run(_check(code))


@main.command("list")
def list_codes():
    """List all configured legal codes."""
    setup_logging()
    registry = load_all_codes()

    if not registry:
        click.echo("No codes configured.")
        return

    click.echo(f"\n{'Code ID':<25} {'Type':<15} {'Source':<15} {'Jurisdiction':<10} {'Expected':<10}")
    click.echo("-" * 80)
    for code_id, config in sorted(registry.items()):
        click.echo(
            f"{code_id:<25} {config.code_type:<15} {config.source:<15} "
            f"{config.jurisdiction:<10} {config.expected_articles:<10}"
        )
    click.echo(f"\nTotal: {len(registry)} codes")


@main.command()
@click.option(
    "--source",
    required=True,
    type=click.Choice([
        "congreso_bc", "diputados", "reglamentos", "tijuana",
        "mexicali", "rosarito",
    ]),
    help="Official source to discover laws from",
)
@click.option(
    "--output",
    "-o",
    type=click.Path(),
    help="Output YAML file path (default: src/config/codes_{source}.yaml)",
)
def discover(source: str, output: str | None):
    """Discover laws from official government index pages."""
    asyncio.run(_discover(source, output))


@main.command()
@click.option("--code-id", required=True, help="Code ID (e.g., penal_bc)")
@click.option("--threshold", default=0.82, type=float, help="Minimum cosine similarity (default: 0.82)")
@click.option("--top-k", default=5, type=int, help="Max neighbors per article (default: 5)")
def semantic(code_id: str, threshold: float, top_k: int):
    """Discover semantic similarity relations using pgvector embeddings."""
    asyncio.run(_semantic(code_id, threshold, top_k))


async def _semantic(code_id: str, threshold: float, top_k: int):
    """Run semantic similarity discovery for a code."""
    settings = ScraperSettings()
    click.echo(f"Discovering semantic relations for {code_id}...")
    click.echo(f"  Threshold: {threshold}, Top-K: {top_k}")

    count = await discover_semantic_relations(
        conninfo=settings.database_url,
        code_id=code_id,
        threshold=threshold,
        top_k=top_k,
    )
    click.echo(f"\nInserted {count} new semantic relations for {code_id}.")


async def _discover(source: str, output: str | None):
    """Run law discovery against an official source."""
    settings = ScraperSettings()
    http = HttpClient(settings)
    discovery = LawDiscovery(http)

    try:
        if source == "congreso_bc":
            click.echo("Discovering BC state laws from congresobc.gob.mx...")
            laws = await discovery.discover_congreso_bc()
            jurisdiction = "bc"
        elif source == "reglamentos":
            click.echo("Discovering federal reglamentos from diputados.gob.mx...")
            laws = await discovery.discover_reglamentos()
            jurisdiction = "federal"
        elif source == "tijuana":
            click.echo("Discovering Tijuana municipal norms from tijuana.gob.mx...")
            laws = await discovery.discover_tijuana()
            jurisdiction = "municipal_tj"
        elif source == "mexicali":
            click.echo("Discovering Mexicali municipal reglamentos from mexicali.gob.mx...")
            laws = await discovery.discover_mexicali()
            jurisdiction = "municipal_mxl"
        elif source == "rosarito":
            click.echo("Discovering Playas de Rosarito municipal norms from rosarito.gob.mx...")
            laws = await discovery.discover_rosarito()
            jurisdiction = "municipal_ros"
        else:
            click.echo("Discovering federal laws from diputados.gob.mx...")
            laws = await discovery.discover_diputados()
            jurisdiction = "federal"

        click.echo(f"\nDiscovered {len(laws)} laws:\n")
        for law in sorted(laws, key=lambda l: l.code_id):
            date_info = f"  [{law.last_reform_date}]" if law.last_reform_date else ""
            click.echo(f"  {law.code_id:<40} {law.code_type:<15}{date_info}")
            click.echo(f"    {law.name[:80]}")

        # Generate YAML
        yaml_content = LawDiscovery.generate_yaml(laws, jurisdiction)

        # Determine output path
        if not output:
            output = f"src/config/codes_{source}.yaml"

        output_path = Path(output)
        output_path.parent.mkdir(parents=True, exist_ok=True)
        output_path.write_text(yaml_content, encoding="utf-8")

        click.echo(f"\nYAML config written to: {output_path}")
        click.echo(f"Total laws: {len(laws)}")

    finally:
        await http.close()


async def _run(
    code: str | None,
    jurisdiction: str | None,
    full: bool,
    dry_run: bool,
):
    """Run the scraping pipeline."""
    if not code and not jurisdiction:
        click.echo("Error: Must specify --code or --jurisdiction", err=True)
        raise SystemExit(1)

    settings = ScraperSettings()
    registry = load_all_codes()
    notifier = Notifier(settings)

    # Determine which codes to scrape
    if code:
        if code not in registry:
            click.echo(f"Error: Unknown code '{code}'", err=True)
            click.echo(f"Available: {', '.join(sorted(registry.keys()))}", err=True)
            raise SystemExit(1)
        codes_to_scrape = [registry[code]]
    else:
        codes_to_scrape = [
            c for c in registry.values() if c.jurisdiction == jurisdiction
        ]
        if not codes_to_scrape:
            click.echo(
                f"Error: No codes found for jurisdiction '{jurisdiction}'", err=True
            )
            raise SystemExit(1)

    pipeline = ScrapePipeline(settings)
    report = IngestionReport(jurisdiction=jurisdiction or code or "unknown")

    try:
        for code_config in codes_to_scrape:
            click.echo(f"\n{'='*60}")
            click.echo(f"Scraping: {code_config.name}")
            click.echo(f"Code ID:  {code_config.code_id}")
            click.echo(f"Source:   {code_config.source}")
            click.echo(f"Mode:     {'Full' if full else 'Incremental'}")
            if dry_run:
                click.echo("          (DRY RUN - no DB changes)")
            click.echo(f"{'='*60}\n")

            import time
            t0 = time.time()
            source_url = code_config.pdf_url or code_config.toc_url or code_config.base_url

            try:
                stats = await pipeline.run(
                    code_config, full=full, dry_run=dry_run
                )
                elapsed_ms = int((time.time() - t0) * 1000)

                click.echo(f"\nResults for {code_config.code_id}:")
                click.echo(f"  Found:     {stats.articles_found}")
                click.echo(f"  Inserted:  {stats.articles_inserted}")
                click.echo(f"  Updated:   {stats.articles_updated}")
                click.echo(f"  Unchanged: {stats.articles_unchanged}")
                click.echo(f"  Errors:    {stats.errors_count}")

                # Get document classification from the scraper if available
                scraper = pipeline.scraper_registry.get(code_config.source)
                doc_type = None
                if scraper and hasattr(scraper, "last_classification") and scraper.last_classification:
                    doc_type = scraper.last_classification.document_type.value

                report.record_success(
                    code_id=code_config.code_id,
                    name=code_config.name,
                    code_type=code_config.code_type,
                    source_url=source_url,
                    article_count=stats.articles_found,
                    articles_inserted=stats.articles_inserted,
                    articles_updated=stats.articles_updated,
                    quality_score=stats.quality_score if hasattr(stats, 'quality_score') else 100.0,
                    elapsed_ms=elapsed_ms,
                    document_type=doc_type,
                )

                await notifier.notify_scrape_complete(code_config.code_id, stats)

            except Exception as e:
                elapsed_ms = int((time.time() - t0) * 1000)
                click.echo(f"\nError scraping {code_config.code_id}: {e}", err=True)

                report.record_failure(
                    code_id=code_config.code_id,
                    name=code_config.name,
                    code_type=code_config.code_type,
                    source_url=source_url,
                    error=e,
                    elapsed_ms=elapsed_ms,
                )

                await notifier.notify_error(code_config.code_id, str(e))

    finally:
        await pipeline.close()

    # Print and save ingestion report
    if not dry_run and len(codes_to_scrape) > 1:
        report.print_report()
        report_path = report.save_report()
        click.echo(f"Report saved: {report_path}")

        if not report.check_tier1_coverage():
            click.echo(
                "\n*** WARNING: Tier 1 coverage is below 100%. "
                "Check critical failures above. ***",
                err=True,
            )


async def _check(code: str):
    """Check for changes in a legal code source."""
    settings = ScraperSettings()
    registry = load_all_codes()

    if code not in registry:
        click.echo(f"Error: Unknown code '{code}'", err=True)
        raise SystemExit(1)

    code_config = registry[code]
    http = HttpClient(settings)
    loader = ArticleLoader(settings.database_url)
    detector = ChangeDetector(http, loader)

    try:
        changed = await detector.check_for_changes(code_config)

        if changed:
            click.echo(f"Changes detected for {code}. Run 'jm-scrape run --code {code}' to update.")
        else:
            click.echo(f"No changes detected for {code}.")
    finally:
        await http.close()


@main.command()
@click.option("--country", default="México", help="Country to filter CIDH cases (default: México, use 'all' for all countries)")
@click.option("--dry-run", is_flag=True, help="Scrape but don't insert into DB")
def cidh(country: str, dry_run: bool):
    """Scrape CIDH cases from corteidh.or.cr."""
    asyncio.run(_cidh(country, dry_run))


async def _cidh(country: str, dry_run: bool):
    """Run the CIDH scraping pipeline."""
    settings = ScraperSettings()
    pipeline = JurisprudencePipeline(settings)

    countries = [] if country.lower() == "all" else [country]
    label = "all countries" if countries is None else country

    click.echo(f"\n{'='*60}")
    click.echo(f"Scraping CIDH cases for: {label}")
    if dry_run:
        click.echo("(DRY RUN - no DB changes)")
    click.echo(f"{'='*60}\n")

    try:
        stats = await pipeline.run_cidh(
            countries=countries,
            dry_run=dry_run,
        )

        click.echo(f"\nResults:")
        click.echo(f"  Found:     {stats.cases_found}")
        click.echo(f"  Inserted:  {stats.cases_inserted}")
        click.echo(f"  Updated:   {stats.cases_updated}")
        click.echo(f"  Unchanged: {stats.cases_unchanged}")
        click.echo(f"  Errors:    {stats.errors_count}")
    finally:
        await pipeline.close()


@main.command()
@click.option("--materia", multiple=True, help="Materias to scrape (default: Penal,Civil,Constitucional,Laboral,Administrativa)")
@click.option("--epoca", multiple=True, help="Épocas: 5ta,6ta,7ma,8va,9na,10ma,11va,12va (default: 9na-12va)")
@click.option("--max-tesis", default=0, type=int, help="Max tesis to scrape (0 = unlimited, default: 0)")
@click.option("--incremental", is_flag=True, help="Only fetch new tesis since last run")
@click.option("--batch-size", default=500, type=int, help="Batch size for processing (default: 500)")
@click.option("--skip-embeddings", is_flag=True, help="Skip embedding generation")
@click.option("--dry-run", is_flag=True, help="Scrape but don't insert into DB")
def sjf(
    materia: tuple[str, ...],
    epoca: tuple[str, ...],
    max_tesis: int,
    incremental: bool,
    batch_size: int,
    skip_embeddings: bool,
    dry_run: bool,
):
    """Scrape SCJN tesis from sjf2.scjn.gob.mx."""
    from src.scrapers.sjf_scraper import EPOCA_MAP

    # Split comma-separated values: --materia "Penal,Civil" → ["Penal", "Civil"]
    materias: list[str] | None = None
    if materia:
        materias = [
            m.strip()
            for raw in materia
            for m in raw.split(",")
            if m.strip()
        ]

    # Parse épocas the same way
    epocas: list[str] | None = None
    if epoca:
        epocas = [
            e.strip()
            for raw in epoca
            for e in raw.split(",")
            if e.strip()
        ]
        # Validate
        invalid = [e for e in epocas if e not in EPOCA_MAP]
        if invalid:
            click.echo(
                f"Error: Invalid época(s): {', '.join(invalid)}. "
                f"Valid: {', '.join(EPOCA_MAP.keys())}",
                err=True,
            )
            raise SystemExit(1)

    asyncio.run(_sjf(materias, epocas, max_tesis, incremental, batch_size, skip_embeddings, dry_run))


async def _sjf(
    materias: list[str] | None,
    epocas: list[str] | None,
    max_tesis: int,
    incremental: bool,
    batch_size: int,
    skip_embeddings: bool,
    dry_run: bool,
):
    """Run the SJF scraping pipeline."""
    from src.scrapers.sjf_scraper import DEFAULT_EPOCAS

    settings = ScraperSettings()
    pipeline = JurisprudencePipeline(settings)

    mat_str = ", ".join(materias) if materias else "all defaults"
    ep_str = ", ".join(epocas) if epocas else ", ".join(DEFAULT_EPOCAS)
    max_str = str(max_tesis) if max_tesis > 0 else "unlimited"

    click.echo(f"\n{'='*60}")
    click.echo(f"Scraping SJF tesis")
    click.echo(f"  Mode:       {'incremental' if incremental else 'full'}")
    click.echo(f"  Materias:   {mat_str}")
    click.echo(f"  Épocas:     {ep_str}")
    click.echo(f"  Max tesis:  {max_str}")
    click.echo(f"  Batch size: {batch_size}")
    if skip_embeddings:
        click.echo("  Embeddings: skipped")
    if dry_run:
        click.echo("  (DRY RUN - no DB changes)")
    click.echo(f"{'='*60}\n")

    try:
        if incremental:
            stats = await pipeline.run_sjf_incremental(
                materias=materias,
                epocas=epocas,
                batch_size=batch_size,
                skip_embeddings=skip_embeddings,
                dry_run=dry_run,
            )
        else:
            stats = await pipeline.run_sjf(
                materias=materias,
                epocas=epocas,
                max_tesis=max_tesis,
                batch_size=batch_size,
                skip_embeddings=skip_embeddings,
                dry_run=dry_run,
            )

        click.echo(f"\nResults:")
        click.echo(f"  Found:     {stats.tesis_found}")
        click.echo(f"  Inserted:  {stats.tesis_inserted}")
        click.echo(f"  Updated:   {stats.tesis_updated}")
        click.echo(f"  Unchanged: {stats.tesis_unchanged}")
        click.echo(f"  Errors:    {stats.errors_count}")
    finally:
        await pipeline.close()


@main.command("backfill-dates")
def backfill_dates():
    """Backfill article_versions.effective_date from legal_codes.last_changed_at."""
    asyncio.run(_backfill_dates())


async def _backfill_dates():
    """Run the effective_date backfill through the scraper's own connection."""
    settings = ScraperSettings()
    loader = ArticleLoader(settings.database_url)

    click.echo("Backfilling article_versions.effective_date...")
    total = await loader.backfill_effective_dates()
    click.echo(f"Done — {total} versions updated.")


@main.command("link-juris")
@click.option(
    "--threshold",
    default=0.75,
    type=float,
    help="Minimum cosine similarity for a link (default: 0.75)",
)
@click.option(
    "--top-k",
    default=5,
    type=int,
    help="Max article links per jurisprudence record (default: 5)",
)
@click.option(
    "--generate-embeddings",
    is_flag=True,
    help="Generate missing embeddings before linking (requires OPENAI_API_KEY)",
)
def link_juris(threshold: float, top_k: int, generate_embeddings: bool):
    """Link jurisprudence and CIDH cases to articles via embedding similarity."""
    asyncio.run(_link_juris(threshold, top_k, generate_embeddings))


async def _link_juris(threshold: float, top_k: int, generate_embeddings: bool):
    """Run the jurisprudence-article linking pipeline."""
    settings = ScraperSettings()

    click.echo(f"\n{'='*60}")
    click.echo("Linking jurisprudence & CIDH cases → articles")
    click.echo(f"  Threshold: {threshold}")
    click.echo(f"  Top-K:     {top_k}")
    click.echo(f"  Generate embeddings: {generate_embeddings}")
    click.echo(f"{'='*60}\n")

    stats = await link_jurisprudence(
        settings=settings,
        threshold=threshold,
        top_k=top_k,
        generate_embeddings=generate_embeddings,
    )

    click.echo(f"\n{'='*60}")
    click.echo("Results:")
    click.echo(f"  Articles with embeddings: {stats.articles_with_embedding}")
    click.echo(f"\n  Jurisprudence:")
    click.echo(f"    Total records:        {stats.juris_total}")
    click.echo(f"    With embeddings:      {stats.juris_with_embedding}")
    click.echo(f"    Embeddings generated: {stats.juris_embeddings_generated}")
    click.echo(f"    Links inserted:       {stats.juris_links_inserted}")
    click.echo(f"    Links skipped (dup):  {stats.juris_links_skipped}")
    click.echo(f"\n  CIDH Cases:")
    click.echo(f"    Total records:        {stats.cidh_total}")
    click.echo(f"    With embeddings:      {stats.cidh_with_embedding}")
    click.echo(f"    Embeddings generated: {stats.cidh_embeddings_generated}")
    click.echo(f"    Links inserted:       {stats.cidh_links_inserted}")
    click.echo(f"    Links skipped (dup):  {stats.cidh_links_skipped}")
    click.echo(f"{'='*60}")


@main.command()
@click.option("--code", help="Code ID to reembed (default: all codes)")
@click.option("--batch-size", default=500, type=int, help="Articles per batch (default: 500)")
@click.option("--limit", default=0, type=int, help="Max articles to process (0 = unlimited)")
def reembed(code: str | None, batch_size: int, limit: int):
    """Generate embeddings for articles that have none (backfill after failures)."""
    asyncio.run(_reembed(code, batch_size, limit))


async def _reembed(code: str | None, batch_size: int, max_limit: int):
    """Backfill missing embeddings for articles with NULL embedding vectors."""
    from src.pipeline.embeddings import EmbeddingClient

    settings = ScraperSettings()
    if not settings.openai_api_key:
        click.echo("Error: OPENAI_API_KEY required for reembed", err=True)
        raise SystemExit(1)

    loader = ArticleLoader(settings.database_url)
    client = EmbeddingClient(settings)

    click.echo(f"\n{'='*60}")
    click.echo("Backfilling missing embeddings")
    if code:
        click.echo(f"  Code:       {code}")
    else:
        click.echo("  Code:       all")
    click.echo(f"  Batch size: {batch_size}")
    click.echo(f"  Limit:      {max_limit or 'unlimited'}")
    click.echo(f"{'='*60}\n")

    total_embedded = 0
    total_failed = 0

    while True:
        remaining = batch_size
        if max_limit > 0:
            remaining = min(batch_size, max_limit - total_embedded - total_failed)
            if remaining <= 0:
                break

        articles = await loader.get_articles_missing_embeddings(
            code_id=code, limit=remaining
        )
        if not articles:
            break

        click.echo(f"Processing batch of {len(articles)} articles...")

        # Build embedding texts matching the format used during scrape
        texts = [
            f"Artículo {a['article_num']}. {a['content']}"
            for a in articles
        ]
        embeddings = await client.generate_batch(texts)

        # Collect successful embeddings
        updates = []
        batch_failed = 0
        for article, emb in zip(articles, embeddings):
            if emb is not None:
                updates.append((str(article["id"]), emb))
            else:
                batch_failed += 1

        if updates:
            count = await loader.batch_update_embeddings(updates)
            total_embedded += count

        total_failed += batch_failed

        click.echo(
            f"  Embedded: {len(updates)}, Failed: {batch_failed}, "
            f"Running total: {total_embedded}"
        )

        # If we got fewer than requested, we're done
        if len(articles) < remaining:
            break

    click.echo(f"\n{'='*60}")
    click.echo(f"Reembed complete")
    click.echo(f"  Embedded: {total_embedded}")
    click.echo(f"  Failed:   {total_failed}")
    click.echo(f"{'='*60}")


@main.command("cleanup-cache")
@click.option("--ttl-hours", default=24, type=int, help="Delete entries older than N hours (default: 24)")
def cleanup_cache(ttl_hours: int):
    """Purge expired embedding cache entries."""
    asyncio.run(_cleanup_cache(ttl_hours))


async def _cleanup_cache(ttl_hours: int):
    """Delete stale embedding_cache rows beyond TTL."""
    settings = ScraperSettings()
    loader = ArticleLoader(settings.database_url)

    async with loader.connect() as conn:
        async with conn.cursor() as cur:
            await cur.execute(
                "DELETE FROM embedding_cache WHERE created_at < NOW() - make_interval(hours => %s)",
                (ttl_hours,),
            )
            deleted = cur.rowcount or 0
        await conn.commit()

    click.echo(f"Deleted {deleted} expired embedding cache entries (TTL: {ttl_hours}h)")


if __name__ == "__main__":
    main()
