import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAuth } from "@/lib/api-auth";

interface ScrapeRunRow {
  code_id: string;
  status: string;
  articles_found: number;
  errors_count: number;
  duration_seconds: number | null;
  started_at: Date;
  completed_at: Date | null;
}

interface StaleCodeRow {
  id: string;
  name: string;
  last_scraped_at: Date | null;
  article_count: number;
}

interface CountDropRow {
  code_id: string;
  latest_count: number;
  previous_count: number;
  drop_pct: number;
}

interface UnverifiedRow {
  code_id: string;
  stale_articles: number;
}

/**
 * GET /api/scrape-health — Scraping pipeline health dashboard.
 *
 * Returns:
 *   - recentRuns: last 20 scrape runs with status/timing
 *   - staleCodes: active codes not scraped in 7+ days
 *   - countDrops: codes where latest scrape found >20% fewer articles
 *   - highErrorRuns: recent runs with >5% error rate
 *   - unverifiedArticles: codes with articles not verified in 14+ days
 */
export async function GET() {
  const auth = await requireAuth({
    rateLimitKey: "scrape-health",
    maxRequests: 10,
  });
  if (auth.response) return auth.response;

  try {
    // Recent scrape runs
    const recentRuns = await prisma.$queryRawUnsafe<ScrapeRunRow[]>(`
      SELECT code_id, status, articles_found, errors_count,
             duration_seconds, started_at, completed_at
      FROM scrape_runs
      ORDER BY started_at DESC
      LIMIT 20
    `);

    // Stale codes: active but not scraped in 7 days
    const staleCodes = await prisma.$queryRawUnsafe<StaleCodeRow[]>(`
      SELECT id, name, last_scraped_at, article_count
      FROM legal_codes
      WHERE is_active = true
        AND (last_scraped_at IS NULL OR last_scraped_at < now() - interval '7 days')
      ORDER BY last_scraped_at ASC NULLS FIRST
      LIMIT 20
    `);

    // Article count drops: latest run vs previous run, >20% drop
    const countDrops = await prisma.$queryRawUnsafe<CountDropRow[]>(`
      WITH ranked AS (
        SELECT code_id, articles_found,
               ROW_NUMBER() OVER (PARTITION BY code_id ORDER BY started_at DESC) AS rn
        FROM scrape_runs
        WHERE status = 'completed'
      )
      SELECT
        r1.code_id,
        r1.articles_found AS latest_count,
        r2.articles_found AS previous_count,
        ROUND((1.0 - r1.articles_found::numeric / NULLIF(r2.articles_found, 0)) * 100, 1) AS drop_pct
      FROM ranked r1
      JOIN ranked r2 ON r1.code_id = r2.code_id AND r2.rn = 2
      WHERE r1.rn = 1
        AND r2.articles_found > 0
        AND r1.articles_found < r2.articles_found * 0.8
      ORDER BY drop_pct DESC
      LIMIT 10
    `);

    // High error runs (>5% error rate in last 50 runs)
    const highErrorRuns = await prisma.$queryRawUnsafe<ScrapeRunRow[]>(`
      SELECT code_id, status, articles_found, errors_count,
             duration_seconds, started_at, completed_at
      FROM scrape_runs
      WHERE status = 'completed'
        AND articles_found > 0
        AND errors_count::float / articles_found > 0.05
      ORDER BY started_at DESC
      LIMIT 10
    `);

    // Unverified articles: codes with articles not verified in 14+ days
    const unverifiedArticles = await prisma.$queryRawUnsafe<UnverifiedRow[]>(`
      SELECT code_id, COUNT(*)::int AS stale_articles
      FROM articles
      WHERE last_verified_at IS NULL
         OR last_verified_at < now() - interval '14 days'
      GROUP BY code_id
      HAVING COUNT(*) > 0
      ORDER BY stale_articles DESC
      LIMIT 20
    `);

    // Summary stats
    const [{ total_codes }] = await prisma.$queryRawUnsafe<[{ total_codes: number }]>(
      `SELECT COUNT(*)::int AS total_codes FROM legal_codes WHERE is_active = true`
    );
    const [{ total_articles }] = await prisma.$queryRawUnsafe<[{ total_articles: number }]>(
      `SELECT COUNT(*)::int AS total_articles FROM articles`
    );
    const [{ total_tesis }] = await prisma.$queryRawUnsafe<[{ total_tesis: number }]>(
      `SELECT COUNT(*)::int AS total_tesis FROM jurisprudence`
    );
    const [{ total_cidh }] = await prisma.$queryRawUnsafe<[{ total_cidh: number }]>(
      `SELECT COUNT(*)::int AS total_cidh FROM cidh_cases`
    );
    const [{ failed_last_24h }] = await prisma.$queryRawUnsafe<[{ failed_last_24h: number }]>(
      `SELECT COUNT(*)::int AS failed_last_24h FROM scrape_runs WHERE status = 'failed' AND started_at > now() - interval '24 hours'`
    );

    return NextResponse.json({
      summary: {
        totalCodes: total_codes,
        totalArticles: total_articles,
        totalTesis: total_tesis,
        totalCidh: total_cidh,
        failedLast24h: failed_last_24h,
        staleCodeCount: staleCodes.length,
        countDropCount: countDrops.length,
      },
      recentRuns: recentRuns.map((r) => ({
        codeId: r.code_id,
        status: r.status,
        articlesFound: r.articles_found,
        errorsCount: r.errors_count,
        durationSeconds: r.duration_seconds,
        startedAt: r.started_at.toISOString(),
        completedAt: r.completed_at?.toISOString() || null,
      })),
      staleCodes: staleCodes.map((c) => ({
        id: c.id,
        name: c.name,
        lastScrapedAt: c.last_scraped_at?.toISOString() || null,
        articleCount: c.article_count,
      })),
      countDrops: countDrops.map((d) => ({
        codeId: d.code_id,
        latestCount: d.latest_count,
        previousCount: d.previous_count,
        dropPct: Number(d.drop_pct),
      })),
      highErrorRuns: highErrorRuns.map((r) => ({
        codeId: r.code_id,
        articlesFound: r.articles_found,
        errorsCount: r.errors_count,
        startedAt: r.started_at.toISOString(),
      })),
      unverifiedArticles: unverifiedArticles.map((u) => ({
        codeId: u.code_id,
        staleArticles: u.stale_articles,
      })),
    });
  } catch (error) {
    console.error("[api/scrape-health]", error);
    return NextResponse.json(
      { error: "Error al obtener estado del scraping" },
      { status: 500 }
    );
  }
}
