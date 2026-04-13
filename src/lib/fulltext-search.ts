import "server-only";
import { prisma } from "@/lib/db";
import type { SearchResult } from "@/types";

interface RawArticleRow {
  id: string;
  article_num: string;
  title: string;
  chapter: string;
  book: string;
  content: string;
  hierarchy_path: string;
  code_id: string;
  code_name: string;
  jurisdiction: string;
  rank: number;
  headline: string;
}

/**
 * Full-text search using PostgreSQL tsvector/tsquery.
 * Uses websearch_to_tsquery('spanish', ...) which supports:
 *   - quoted phrases: "legitima defensa"
 *   - boolean operators: homicidio OR lesiones
 *   - exclusion: homicidio -culposo
 *
 * Relevance scored with ts_rank_cd(), normalized to 0-100.
 * ts_headline() provides highlighted snippets.
 */
export async function fullTextSearch(
  query: string,
  codeId?: string,
  limit: number = 20
): Promise<SearchResult[]> {
  const params: unknown[] = [query, limit];
  let codeFilter = "";

  if (codeId) {
    codeFilter = `AND a.code_id = $3`;
    params.push(codeId);
  }

  const sql = `
    SELECT
      a.id, a.article_num, a.title, a.chapter, a.book, a.content,
      a.hierarchy_path, a.code_id, c.name AS code_name, c.jurisdiction,
      ts_rank_cd(a.search_vector, websearch_to_tsquery('spanish', $1)) AS rank,
      ts_headline('spanish', a.content, websearch_to_tsquery('spanish', $1),
        'StartSel=<mark>, StopSel=</mark>, MaxWords=35, MinWords=15, MaxFragments=2'
      ) AS headline
    FROM articles a
    JOIN legal_codes c ON c.id = a.code_id
    WHERE a.search_vector @@ websearch_to_tsquery('spanish', $1)
      ${codeFilter}
    ORDER BY rank DESC
    LIMIT $2
  `;

  const results = await prisma.$queryRawUnsafe<RawArticleRow[]>(sql, ...params);

  if (results.length === 0) return [];

  // Normalize ranks to 0-100 (relative to top result)
  const maxRank = results[0].rank || 1;

  return results.map((r) => ({
    id: r.id,
    articleNum: r.article_num,
    title: r.title,
    chapter: r.chapter,
    book: r.book,
    content: r.headline || r.content,
    hierarchyPath: r.hierarchy_path,
    relevance: Math.round((r.rank / maxRank) * 100),
    codeId: r.code_id,
    codeName: r.code_name,
    jurisdiction: r.jurisdiction,
  }));
}
