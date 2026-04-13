import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAuth } from "@/lib/api-auth";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth({ rateLimitKey: "historial", maxRequests: 30, requireSubscription: false });
  if (auth.response) return auth.response;

  const { id } = await params;

  try {
    const [article, versions] = await Promise.all([
      prisma.article.findUnique({
        where: { id },
        select: { id: true, articleNum: true, codeId: true },
      }),
      prisma.articleVersion.findMany({
        where: { articleId: id },
        orderBy: { versionNumber: "desc" },
        include: {
          decree: {
            select: {
              id: true,
              decreeNumber: true,
              publishDate: true,
              effectiveDate: true,
              description: true,
            },
          },
        },
      }),
    ]);

    if (!article) {
      return NextResponse.json(
        { error: "Artículo no encontrado" },
        { status: 404 }
      );
    }

    return NextResponse.json({
      articleId: article.id,
      articleNum: article.articleNum,
      codeId: article.codeId,
      totalVersions: versions.length,
      versions: versions.map((v) => ({
        id: v.id,
        versionNumber: v.versionNumber,
        content: v.content,
        contentHash: v.contentHash,
        book: v.book,
        title: v.title,
        chapter: v.chapter,
        changedFields: v.changedFields,
        detectedAt: v.detectedAt.toISOString(),
        effectiveDate: v.effectiveDate?.toISOString() ?? null,
        validFrom: v.validFrom?.toISOString() ?? null,
        validTo: v.validTo?.toISOString() ?? null,
        decree: v.decree
          ? {
              id: v.decree.id,
              decreeNumber: v.decree.decreeNumber,
              publishDate: v.decree.publishDate.toISOString(),
              effectiveDate: v.decree.effectiveDate?.toISOString() ?? null,
              description: v.decree.description,
            }
          : null,
      })),
    }, {
      headers: {
        "Cache-Control": "private, s-maxage=60, stale-while-revalidate=300",
      },
    });
  } catch (error) {
    console.error("[api/articulos/id/historial]", error);
    return NextResponse.json(
      { error: "Error al cargar historial" },
      { status: 500 }
    );
  }
}
