import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { Prisma } from "@/generated/prisma/client";
import { requireAuth } from "@/lib/api-auth";
import { parseArticleReference } from "@/lib/article-reference-parser";

export async function GET(request: NextRequest) {
  const auth = await requireAuth({
    rateLimitKey: "buscar-rapido",
    maxRequests: 60,
  });
  if (auth.response) return auth.response;

  const q = request.nextUrl.searchParams.get("q")?.trim();
  if (!q || q.length < 1) {
    return NextResponse.json([]);
  }

  try {
    // Detect structured article reference (e.g., "Art. 123 CPF")
    // No codes available server-side here, but codeId can come from alias resolution on client
    const ref = parseArticleReference(q);

    if (ref) {
      // Exact lookup — much faster and more precise than ILIKE
      const rows = ref.codeId
        ? await prisma.$queryRaw<
            { id: string; article_num: string; code_id: string; book: string; title: string; chapter: string }[]
          >(
            Prisma.sql`
              SELECT a.id, a.article_num, a.code_id, a.book, a.title, a.chapter
              FROM articles a
              WHERE a.article_num = ${ref.articleNum} AND a.code_id = ${ref.codeId}
              LIMIT 1
            `
          )
        : await prisma.$queryRaw<
            { id: string; article_num: string; code_id: string; book: string; title: string; chapter: string }[]
          >(
            Prisma.sql`
              SELECT a.id, a.article_num, a.code_id, a.book, a.title, a.chapter
              FROM articles a
              JOIN legal_codes c ON c.id = a.code_id
              WHERE a.article_num = ${ref.articleNum}
              ORDER BY c.article_count DESC
              LIMIT 8
            `
          );

      if (rows.length > 0) {
        return NextResponse.json(
          rows.map((r) => ({
            id: r.id,
            articleNum: r.article_num,
            codeId: r.code_id,
            book: r.book,
            title: r.title,
            chapter: r.chapter,
          }))
        );
      }
      // Fall through to ILIKE if exact match found nothing
    }

    // Fallback: ILIKE search on article_num and content
    if (q.length < 2) {
      return NextResponse.json([]);
    }

    const pattern = `%${q}%`;

    const results = await prisma.$queryRawUnsafe<
      {
        id: string;
        article_num: string;
        code_id: string;
        book: string;
        title: string;
        chapter: string;
      }[]
    >(
      `SELECT id, article_num, code_id, book, title, chapter
       FROM articles
       WHERE article_num ILIKE $1
          OR content ILIKE $1
       ORDER BY
         CASE WHEN article_num ILIKE $1 THEN 0 ELSE 1 END,
         code_id, article_num
       LIMIT 8`,
      pattern
    );

    const mapped = results.map((r) => ({
      id: r.id,
      articleNum: r.article_num,
      codeId: r.code_id,
      book: r.book,
      title: r.title,
      chapter: r.chapter,
    }));

    return NextResponse.json(mapped);
  } catch (error) {
    console.error("[api/articulos/buscar-rapido]", error);
    return NextResponse.json(
      { error: "Error en la búsqueda rápida" },
      { status: 500 }
    );
  }
}
