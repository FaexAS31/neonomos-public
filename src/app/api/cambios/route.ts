import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAuth } from "@/lib/api-auth";

export async function GET(request: NextRequest) {
  const auth = await requireAuth({ rateLimitKey: "cambios", maxRequests: 30, requireSubscription: false });
  if (auth.response) return auth.response;

  const searchParams = request.nextUrl.searchParams;
  const codeId = searchParams.get("codeId");
  const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
  const limit = Math.min(50, Math.max(1, parseInt(searchParams.get("limit") || "20", 10)));
  const skip = (page - 1) * limit;

  try {
    const where = codeId
      ? { article: { codeId } }
      : {};

    const [versions, total] = await Promise.all([
      prisma.articleVersion.findMany({
        where,
        orderBy: { detectedAt: "desc" },
        skip,
        take: limit,
        include: {
          article: {
            select: {
              id: true,
              articleNum: true,
              codeId: true,
              hierarchyPath: true,
            },
          },
          scrapeRun: {
            select: {
              id: true,
              status: true,
              startedAt: true,
            },
          },
          decree: {
            select: {
              id: true,
              decreeNumber: true,
              publishDate: true,
              description: true,
            },
          },
        },
      }),
      prisma.articleVersion.count({ where }),
    ]);

    const changes = versions.map((v) => {
      const changedFields = v.changedFields as Record<string, unknown> | null;
      let changeType: "added" | "modified" | "unknown" = "unknown";
      if (v.versionNumber === 1) {
        changeType = "added";
      } else if (changedFields && Object.keys(changedFields).length > 0) {
        changeType = "modified";
      }

      return {
        id: v.id,
        changeType,
        versionNumber: v.versionNumber,
        detectedAt: v.detectedAt.toISOString(),
        effectiveDate: v.effectiveDate?.toISOString() ?? null,
        article: {
          id: v.article.id,
          articleNum: v.article.articleNum,
          codeId: v.article.codeId,
          hierarchyPath: v.article.hierarchyPath,
        },
        changedFields: changedFields ? Object.keys(changedFields) : [],
        decree: v.decree
          ? {
              id: v.decree.id,
              decreeNumber: v.decree.decreeNumber,
              publishDate: v.decree.publishDate.toISOString(),
              description: v.decree.description,
            }
          : null,
      };
    });

    return NextResponse.json({
      changes,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    }, {
      headers: {
        "Cache-Control": "private, s-maxage=60, stale-while-revalidate=300",
      },
    });
  } catch (error) {
    console.error("[api/cambios]", error);
    return NextResponse.json(
      { error: "Error al cargar cambios" },
      { status: 500 }
    );
  }
}
