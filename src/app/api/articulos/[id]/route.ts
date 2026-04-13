import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAuth } from "@/lib/api-auth";
import type { ArticleDetail, ArticleRelation, KnowledgePath } from "@/types";

function validateKnowledgePath(data: unknown): KnowledgePath | null {
  if (!data || typeof data !== "object") return null;
  const kp = data as Record<string, unknown>;
  return {
    coreConcept: typeof kp.coreConcept === "string" ? kp.coreConcept : null,
    legalRequirements: Array.isArray(kp.legalRequirements) ? kp.legalRequirements : [],
    caseInterpretations: Array.isArray(kp.caseInterpretations) ? kp.caseInterpretations : [],
    jurisprudentialMeaning: typeof kp.jurisprudentialMeaning === "string" ? kp.jurisprudentialMeaning : null,
  };
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth({ rateLimitKey: "articulo-detail", maxRequests: 60, requireSubscription: false });
  if (auth.response) return auth.response;

  const { id } = await params;

  try {
    const [article, versionCount, latestVersion] = await Promise.all([
      prisma.article.findUnique({
        where: { id },
        include: {
          sourceRelations: {
            take: 50,
            include: {
              targetArticle: {
                select: { id: true, articleNum: true, content: true },
              },
            },
          },
          targetRelations: {
            take: 50,
            include: {
              sourceArticle: {
                select: { id: true, articleNum: true, content: true },
              },
            },
          },
        },
      }),
      prisma.articleVersion.count({ where: { articleId: id } }),
      prisma.articleVersion.findFirst({
        where: { articleId: id },
        orderBy: { versionNumber: "desc" },
        select: {
          effectiveDate: true,
          detectedAt: true,
          decree: {
            select: { decreeNumber: true, description: true },
          },
        },
      }),
    ]);

    // Fetch linked jurisprudence (tesis + CIDH cases)
    const [linkedTesis, linkedCidh] = await Promise.all([
      prisma.articleJurisprudence.findMany({
        where: { articleId: id },
        orderBy: { relevanceScore: "desc" },
        take: 10,
        include: {
          jurisprudence: {
            select: { id: true, registroDigital: true, tipo: true, epoca: true, instancia: true, rubro: true },
          },
        },
      }),
      prisma.articleCidh.findMany({
        where: { articleId: id },
        orderBy: { relevanceScore: "desc" },
        take: 5,
        include: {
          cidhCase: {
            select: { id: true, caseName: true, country: true, caseType: true },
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

    const relations: ArticleRelation[] = [
      ...article.sourceRelations.map((r) => ({
        id: r.id,
        targetArticleId: r.targetArticle.id,
        targetArticleNum: r.targetArticle.articleNum,
        relationType: r.relationType,
        context: r.context,
        direction: "outgoing" as const,
        snippet: r.targetArticle.content.slice(0, 150),
      })),
      ...article.targetRelations.map((r) => ({
        id: r.id,
        targetArticleId: r.sourceArticle.id,
        targetArticleNum: r.sourceArticle.articleNum,
        relationType: r.relationType,
        context: r.context,
        direction: "incoming" as const,
        snippet: r.sourceArticle.content.slice(0, 150),
      })),
    ];

    // Determine vigency status — prefer effectiveDate (reform date), fallback to detectedAt
    const lastReformDate = latestVersion?.effectiveDate ?? latestVersion?.detectedAt ?? null;
    const ninetyDaysAgo = new Date(
      Date.now() - 90 * 24 * 60 * 60 * 1000
    );
    let vigencyStatus: "vigente" | "reformado_reciente" | "sin_reformas" =
      "sin_reformas";
    if (lastReformDate) {
      vigencyStatus =
        lastReformDate > ninetyDaysAgo ? "reformado_reciente" : "vigente";
    }

    const detail: ArticleDetail = {
      id: article.id,
      codeId: article.codeId,
      book: article.book,
      title: article.title,
      chapter: article.chapter,
      articleNum: article.articleNum,
      content: article.content,
      hierarchyPath: article.hierarchyPath,
      lastUpdated: article.lastUpdated?.toISOString() ?? null,
      relations,
      versionCount,
      lastReformDate: lastReformDate?.toISOString() ?? null,
      lastReformDecree: latestVersion?.decree
        ? {
            number: latestVersion.decree.decreeNumber,
            description: latestVersion.decree.description,
          }
        : null,
      vigencyStatus,
      summary: article.summary ?? null,
      knowledgePath: article.knowledgePath ? validateKnowledgePath(article.knowledgePath) : null,
      sourceUrl: article.sourceUrl ?? null,
      sourcePageNum: article.sourcePageNum ?? null,
      verificationStatus: (article.verificationStatus as ArticleDetail["verificationStatus"]) ?? "verified",
      lastVerifiedAt: article.lastVerifiedAt?.toISOString() ?? null,
      hasSourceDocument: !!article.sourceDocumentId,
      jurisprudence: {
        tesis: linkedTesis.map((lt) => ({
          id: lt.jurisprudence.id,
          registroDigital: lt.jurisprudence.registroDigital,
          tipo: lt.jurisprudence.tipo,
          epoca: lt.jurisprudence.epoca,
          instancia: lt.jurisprudence.instancia,
          rubro: lt.jurisprudence.rubro,
          relevanceScore: lt.relevanceScore,
        })),
        cidh: linkedCidh.map((lc) => ({
          id: lc.cidhCase.id,
          caseName: lc.cidhCase.caseName,
          country: lc.cidhCase.country,
          caseType: lc.cidhCase.caseType,
          relevanceScore: lc.relevanceScore,
        })),
      },
    };

    return NextResponse.json(detail, {
      headers: {
        "Cache-Control": "private, s-maxage=60, stale-while-revalidate=300",
      },
    });
  } catch (error) {
    console.error("[api/articulos/id]", error);
    return NextResponse.json(
      { error: "Error al cargar el artículo" },
      { status: 500 }
    );
  }
}
