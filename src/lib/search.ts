import { Prisma } from "@/generated/prisma/client";
import { prisma } from "./db";
import type { SearchResult } from "@/types";

/**
 * Semantic search using pgvector cosine distance with HNSW index.
 * Score transformation: relevance = (1 - cosine_distance) * 100
 * Similarity threshold (>= 0.5) applied post-query to allow HNSW
 * index to perform pure ANN search with LIMIT, then filter.
 * JOINs legal_codes to include codeName and jurisdiction.
 */
export async function semanticSearch(
  queryEmbedding: number[],
  codeId?: string,
  limit: number = 10
): Promise<SearchResult[]> {
  const embeddingStr = `[${queryEmbedding.join(",")}]`;

  interface RawRow {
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
    similarity: number;
  }

  // Fetch more candidates than needed so post-filter still yields enough results
  const fetchLimit = limit * 2;

  const results = codeId
    ? await prisma.$queryRaw<RawRow[]>(
        Prisma.sql`SELECT
          a.id, a.article_num, a.title, a.chapter, a.book, a.content, a.hierarchy_path,
          a.code_id, c.name AS code_name, c.jurisdiction,
          1 - (a.embedding <=> ${embeddingStr}::vector) as similarity
        FROM articles a
        JOIN legal_codes c ON c.id = a.code_id
        WHERE a.code_id = ${codeId}
          AND a.embedding IS NOT NULL
        ORDER BY a.embedding <=> ${embeddingStr}::vector
        LIMIT ${fetchLimit}`
      )
    : await prisma.$queryRaw<RawRow[]>(
        Prisma.sql`SELECT
          a.id, a.article_num, a.title, a.chapter, a.book, a.content, a.hierarchy_path,
          a.code_id, c.name AS code_name, c.jurisdiction,
          1 - (a.embedding <=> ${embeddingStr}::vector) as similarity
        FROM articles a
        JOIN legal_codes c ON c.id = a.code_id
        WHERE a.embedding IS NOT NULL
        ORDER BY a.embedding <=> ${embeddingStr}::vector
        LIMIT ${fetchLimit}`
      );

  return results
    .filter((r) => r.similarity >= 0.5)
    .slice(0, limit)
    .map((r) => ({
      id: r.id,
      articleNum: r.article_num,
      title: r.title,
      chapter: r.chapter,
      book: r.book,
      content: r.content,
      hierarchyPath: r.hierarchy_path,
      relevance: Math.round(r.similarity * 100),
      codeId: r.code_id,
      codeName: r.code_name,
      jurisdiction: r.jurisdiction,
    }));
}
