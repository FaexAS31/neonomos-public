import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAuth } from "@/lib/api-auth";
import { Prisma } from "@/generated/prisma/client";

interface LookupRow {
  id: string;
  article_num: string;
  code_id: string;
  code_name: string;
  jurisdiction: string;
  book: string;
  title: string;
  chapter: string;
  snippet: string;
}

export async function GET(request: NextRequest) {
  const auth = await requireAuth({
    rateLimitKey: "lookup",
    maxRequests: 60,
  });
  if (auth.response) return auth.response;

  const num = request.nextUrl.searchParams.get("num")?.trim();
  const codeId = request.nextUrl.searchParams.get("codeId")?.trim();

  if (!num || num.length > 50) {
    return NextResponse.json(
      { error: "Parámetro 'num' requerido (máx. 50 caracteres)" },
      { status: 400 }
    );
  }

  try {
    if (codeId) {
      // Exact lookup with code_id — uses unique index (code_id, article_num)
      const rows = await prisma.$queryRaw<LookupRow[]>(
        Prisma.sql`
          SELECT a.id, a.article_num, a.code_id, c.name AS code_name, c.jurisdiction,
                 a.book, a.title, a.chapter,
                 LEFT(a.content, 150) AS snippet
          FROM articles a
          JOIN legal_codes c ON c.id = a.code_id
          WHERE a.article_num = ${num} AND a.code_id = ${codeId}
          LIMIT 1
        `
      );

      const exact = rows.length > 0 ? mapRow(rows[0]) : null;
      return NextResponse.json({ exact, alternatives: [] });
    }

    // Lookup across all laws — order by article_count DESC (bigger laws first)
    const rows = await prisma.$queryRaw<LookupRow[]>(
      Prisma.sql`
        SELECT a.id, a.article_num, a.code_id, c.name AS code_name,
               a.book, a.title, a.chapter,
               LEFT(a.content, 150) AS snippet
        FROM articles a
        JOIN legal_codes c ON c.id = a.code_id
        WHERE a.article_num = ${num}
        ORDER BY c.article_count DESC
        LIMIT 10
      `
    );

    const exact = rows.length > 0 ? mapRow(rows[0]) : null;
    const alternatives = rows.length > 1 ? rows.slice(1).map(mapRow) : [];

    return NextResponse.json({ exact, alternatives });
  } catch (error) {
    console.error("[api/articulos/lookup]", error);
    return NextResponse.json(
      { error: "Error en la búsqueda" },
      { status: 500 }
    );
  }
}

function mapRow(r: LookupRow) {
  return {
    id: r.id,
    articleNum: r.article_num,
    codeId: r.code_id,
    codeName: r.code_name,
    jurisdiction: r.jurisdiction,
    book: r.book,
    title: r.title,
    chapter: r.chapter,
    snippet: r.snippet,
  };
}
