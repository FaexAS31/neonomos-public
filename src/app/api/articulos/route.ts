import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { buildHierarchyTree } from "@/lib/hierarchy";
import { requireAuth } from "@/lib/api-auth";

export async function GET(request: NextRequest) {
  const auth = await requireAuth({ rateLimitKey: "articulos-tree", maxRequests: 30, requireSubscription: false });
  if (auth.response) return auth.response;

  try {
    const codeId = request.nextUrl.searchParams.get("codeId");
    if (!codeId) {
      return NextResponse.json(
        { error: "Parametro codeId requerido" },
        { status: 400 }
      );
    }

    const articles = await prisma.article.findMany({
      where: { codeId },
      select: {
        id: true,
        book: true,
        title: true,
        chapter: true,
        articleNum: true,
        sourceRelations: { select: { id: true }, take: 1 },
        targetRelations: { select: { id: true }, take: 1 },
      },
      orderBy: [
        { book: "asc" },
        { title: "asc" },
        { chapter: "asc" },
        { articleNum: "asc" },
      ],
    });

    const rows = articles.map((a) => ({
      id: a.id,
      book: a.book,
      title: a.title,
      chapter: a.chapter,
      articleNum: a.articleNum,
      hasRelations:
        a.sourceRelations.length > 0 || a.targetRelations.length > 0,
    }));

    const tree = buildHierarchyTree(rows);

    return NextResponse.json(tree, {
      headers: {
        "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
      },
    });
  } catch (error) {
    console.error("[api/articulos]", error);
    return NextResponse.json(
      { error: "Error al cargar artículos" },
      { status: 500 }
    );
  }
}
