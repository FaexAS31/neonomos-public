/**
 * Data quality audit script.
 * Runs diagnostic queries against the database and reports findings.
 *
 * Usage: npx tsx scripts/audit-data-quality.ts
 */

import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";
import { PrismaClient } from "../src/generated/prisma/client.js";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error("Missing DATABASE_URL");
  process.exit(1);
}

const pool = new pg.Pool({
  connectionString: DATABASE_URL,
  ssl: DATABASE_URL.includes("sslmode=require")
    ? { rejectUnauthorized: false }
    : undefined,
});
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

interface Row { [key: string]: unknown }

async function query(sql: string): Promise<Row[]> {
  return prisma.$queryRawUnsafe<Row[]>(sql);
}

function printTable(title: string, rows: Row[]) {
  console.log(`\n═══ ${title} ═══`);
  if (rows.length === 0) {
    console.log("  (no results)");
    return;
  }
  console.table(rows);
}

async function audit() {
  console.log("=== NEONOMOS DATA QUALITY AUDIT ===\n");

  // 1. Overview
  printTable("Articles per jurisdiction", await query(`
    SELECT lc.jurisdiction, COUNT(a.id)::int as articles, COUNT(DISTINCT a.code_id)::int as codes
    FROM articles a JOIN legal_codes lc ON a.code_id = lc.id
    GROUP BY lc.jurisdiction ORDER BY articles DESC
  `));

  // 2. Total counts
  printTable("Table counts", await query(`
    SELECT 'articles' as tbl, COUNT(*)::int as cnt FROM articles
    UNION ALL SELECT 'legal_codes', COUNT(*)::int FROM legal_codes
    UNION ALL SELECT 'legal_topics', COUNT(*)::int FROM legal_topics
    UNION ALL SELECT 'jurisprudence', COUNT(*)::int FROM jurisprudence
    UNION ALL SELECT 'cidh_cases', COUNT(*)::int FROM cidh_cases
    UNION ALL SELECT 'article_versions', COUNT(*)::int FROM article_versions
    UNION ALL SELECT 'reform_decrees', COUNT(*)::int FROM reform_decrees
    UNION ALL SELECT 'article_relations', COUNT(*)::int FROM article_relations
    UNION ALL SELECT 'scrape_runs', COUNT(*)::int FROM scrape_runs
    ORDER BY tbl
  `));

  // 3. Empty or very short content
  printTable("Articles with short content (<50 chars)", await query(`
    SELECT a.code_id, COUNT(*)::int as count, MIN(LENGTH(a.content))::int as min_len
    FROM articles a WHERE LENGTH(a.content) < 50
    GROUP BY a.code_id ORDER BY count DESC LIMIT 15
  `));

  // 4. Empty content
  printTable("Articles with empty content", await query(`
    SELECT a.code_id, COUNT(*)::int as count
    FROM articles a WHERE TRIM(a.content) = '' OR a.content IS NULL
    GROUP BY a.code_id ORDER BY count DESC LIMIT 10
  `));

  // 5. Content length distribution
  printTable("Content length distribution", await query(`
    SELECT
      CASE
        WHEN LENGTH(content) < 50 THEN '<50'
        WHEN LENGTH(content) < 200 THEN '50-199'
        WHEN LENGTH(content) < 500 THEN '200-499'
        WHEN LENGTH(content) < 1000 THEN '500-999'
        WHEN LENGTH(content) < 5000 THEN '1000-4999'
        ELSE '5000+'
      END as length_range,
      COUNT(*)::int as articles
    FROM articles
    GROUP BY 1 ORDER BY MIN(LENGTH(content))
  `));

  // 6. Hierarchy path issues
  printTable("Articles with empty hierarchy path", await query(`
    SELECT code_id, COUNT(*)::int as count
    FROM articles WHERE TRIM(hierarchy_path) = '' OR hierarchy_path IS NULL
    GROUP BY code_id ORDER BY count DESC LIMIT 10
  `));

  // 7. Missing book/title/chapter
  printTable("Articles with empty book", await query(`
    SELECT code_id, COUNT(*)::int as count
    FROM articles WHERE TRIM(book) = ''
    GROUP BY code_id ORDER BY count DESC LIMIT 10
  `));

  printTable("Articles with empty title", await query(`
    SELECT code_id, COUNT(*)::int as count
    FROM articles WHERE TRIM(title) = ''
    GROUP BY code_id ORDER BY count DESC LIMIT 10
  `));

  // 8. Duplicate article numbers within same code
  printTable("Codes with duplicate article numbers", await query(`
    SELECT code_id, article_num, COUNT(*)::int as dupes
    FROM articles
    GROUP BY code_id, article_num HAVING COUNT(*) > 1
    ORDER BY dupes DESC LIMIT 15
  `));

  // 9. Codes with very few articles (potential scraping issues)
  printTable("Codes with <5 articles", await query(`
    SELECT lc.id as code_id, lc.name, lc.article_count::int
    FROM legal_codes lc
    WHERE lc.article_count > 0 AND lc.article_count < 5
    ORDER BY lc.article_count LIMIT 15
  `));

  // 10. Codes with 0 articles (configured but not scraped)
  printTable("Codes with 0 articles", await query(`
    SELECT lc.id, lc.jurisdiction, lc.code_type, lc.is_active::text
    FROM legal_codes lc WHERE lc.article_count = 0
    ORDER BY lc.jurisdiction, lc.id LIMIT 20
  `));

  // 11. Encoding issues (mojibake indicators)
  printTable("Articles with encoding issues (Ã, â€)", await query(`
    SELECT code_id, COUNT(*)::int as count
    FROM articles
    WHERE content LIKE '%Ã%' OR content LIKE '%â€%' OR content LIKE '%Ã±%'
    GROUP BY code_id ORDER BY count DESC LIMIT 10
  `));

  // 12. Article numbering gaps (missing sequential articles)
  printTable("Top codes by article count", await query(`
    SELECT lc.id, lc.name, lc.article_count::int, lc.jurisdiction
    FROM legal_codes lc
    ORDER BY lc.article_count DESC LIMIT 15
  `));

  // 13. Scrape run health
  printTable("Recent scrape runs (last 10)", await query(`
    SELECT code_id, status, articles_found::int, articles_inserted::int,
           articles_updated::int, errors_count::int,
           TO_CHAR(started_at, 'YYYY-MM-DD HH24:MI') as started
    FROM scrape_runs
    ORDER BY started_at DESC LIMIT 10
  `));

  // 14. Scrape errors
  printTable("Scrape runs with errors", await query(`
    SELECT code_id, status, errors_count::int, error_details::text,
           TO_CHAR(started_at, 'YYYY-MM-DD') as date
    FROM scrape_runs WHERE errors_count > 0
    ORDER BY started_at DESC LIMIT 10
  `));

  // 15. Content hash coverage (for change detection)
  printTable("Content hash coverage", await query(`
    SELECT
      COUNT(*)::int as total,
      COUNT(content_hash)::int as with_hash,
      (COUNT(*) - COUNT(content_hash))::int as without_hash
    FROM articles
  `));

  // 16. Version history coverage
  printTable("Version history stats", await query(`
    SELECT
      COUNT(DISTINCT article_id)::int as articles_with_versions,
      COUNT(*)::int as total_versions,
      MAX(version_number)::int as max_version_num,
      (SELECT COUNT(*)::int FROM articles) as total_articles
    FROM article_versions
  `));

  // 17. Relations coverage
  printTable("Article relations stats", await query(`
    SELECT relation_type, discovery_method, COUNT(*)::int as count
    FROM article_relations
    GROUP BY relation_type, discovery_method
    ORDER BY count DESC LIMIT 10
  `));

  // 18. Summary: overall health score
  const totalArticles = (await query(`SELECT COUNT(*)::int as c FROM articles`))[0]?.c as number;
  const shortContent = (await query(`SELECT COUNT(*)::int as c FROM articles WHERE LENGTH(content) < 50`))[0]?.c as number;
  const emptyHierarchy = (await query(`SELECT COUNT(*)::int as c FROM articles WHERE TRIM(hierarchy_path) = ''`))[0]?.c as number;
  const withHash = (await query(`SELECT COUNT(content_hash)::int as c FROM articles`))[0]?.c as number;
  const encodingIssues = (await query(`SELECT COUNT(*)::int as c FROM articles WHERE content LIKE '%Ã%' OR content LIKE '%â€%'`))[0]?.c as number;

  console.log("\n═══ HEALTH SUMMARY ═══");
  console.log(`  Total articles: ${totalArticles}`);
  console.log(`  Short content (<50 chars): ${shortContent} (${((shortContent / totalArticles) * 100).toFixed(1)}%)`);
  console.log(`  Empty hierarchy path: ${emptyHierarchy} (${((emptyHierarchy / totalArticles) * 100).toFixed(1)}%)`);
  console.log(`  With content hash: ${withHash} (${((withHash / totalArticles) * 100).toFixed(1)}%)`);
  console.log(`  Encoding issues: ${encodingIssues} (${((encodingIssues / totalArticles) * 100).toFixed(1)}%)`);

  const healthScore = (
    (1 - shortContent / totalArticles) * 25 +
    (1 - emptyHierarchy / totalArticles) * 25 +
    (withHash / totalArticles) * 25 +
    (1 - encodingIssues / totalArticles) * 25
  ).toFixed(1);
  console.log(`\n  DATA HEALTH SCORE: ${healthScore}/100`);
}

audit()
  .catch((err) => {
    console.error("Audit failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
    await pool.end();
  });
