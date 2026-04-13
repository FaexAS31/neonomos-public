import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAuth } from "@/lib/api-auth";

// GET /api/articulos/by-ref?codeId=xxx&num=42
// Used by peek windows to fetch article content by code+number reference
export async function GET(request: NextRequest) {
  const auth = await requireAuth({ rateLimitKey: "by-ref", maxRequests: 60, requireSubscription: false });
  if (auth.response) return auth.response;

  const codeId = request.nextUrl.searchParams.get("codeId");
  const num = request.nextUrl.searchParams.get("num");

  if (!codeId || !num) {
    return NextResponse.json(
      { error: "codeId y num son requeridos" },
      { status: 400 }
    );
  }

  try {
    const article = await prisma.article.findUnique({
      where: { codeId_articleNum: { codeId, articleNum: num } },
      select: {
        id: true,
        articleNum: true,
        content: true,
        chapter: true,
        book: true,
        title: true,
      },
    });

    if (!article) {
      return NextResponse.json(
        { error: "Artículo no encontrado" },
        { status: 404 }
      );
    }

    return NextResponse.json(article, {
      headers: {
        "Cache-Control": "private, s-maxage=120, stale-while-revalidate=600",
      },
    });
  } catch (error) {
    console.error("[api/articulos/by-ref]", error);
    return NextResponse.json(
      { error: "Error al buscar artículo" },
      { status: 500 }
    );
  }
}
