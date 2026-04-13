import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/api-auth";
import { prisma } from "@/lib/db";

/**
 * GET /api/jurisprudencia/cidh/:id — Full CIDH case detail with linked articles.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth({
    rateLimitKey: "jurisprudencia-cidh-detail",
    maxRequests: 60,
    requireSubscription: false,
  });
  if (auth.response) return auth.response;

  const { id } = await params;

  try {
    const cidhCase = await prisma.cidhCase.findUnique({
      where: { id },
      select: {
        id: true,
        caseName: true,
        caseNumber: true,
        country: true,
        decisionDate: true,
        caseType: true,
        summary: true,
        fullText: true,
        sourceUrl: true,
        scrapedAt: true,
        articleLinks: {
          select: {
            relevanceScore: true,
            article: {
              select: {
                id: true,
                articleNum: true,
                codeId: true,
                legalCode: {
                  select: {
                    name: true,
                  },
                },
              },
            },
          },
          orderBy: { relevanceScore: "desc" },
        },
      },
    });

    if (!cidhCase) {
      return NextResponse.json(
        { error: "Caso CIDH no encontrado" },
        { status: 404 }
      );
    }

    const linkedArticles = cidhCase.articleLinks.map((link) => ({
      id: link.article.id,
      articleNum: link.article.articleNum,
      codeId: link.article.codeId,
      codeName: link.article.legalCode.name,
      relevanceScore: link.relevanceScore,
    }));

    return NextResponse.json(
      {
        id: cidhCase.id,
        caseName: cidhCase.caseName,
        caseNumber: cidhCase.caseNumber,
        country: cidhCase.country,
        decisionDate: cidhCase.decisionDate?.toISOString() || null,
        caseType: cidhCase.caseType,
        summary: cidhCase.summary,
        fullText: cidhCase.fullText,
        sourceUrl: cidhCase.sourceUrl,
        scrapedAt: cidhCase.scrapedAt.toISOString(),
        linkedArticles,
      },
      {
        headers: {
          "Cache-Control":
            "private, s-maxage=120, stale-while-revalidate=600",
        },
      }
    );
  } catch (error) {
    console.error("[api/jurisprudencia/cidh/id]", error);
    return NextResponse.json(
      { error: "Error al obtener caso CIDH" },
      { status: 500 }
    );
  }
}
