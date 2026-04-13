import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/api-auth";
import { prisma } from "@/lib/db";

/**
 * GET /api/jurisprudencia/tesis/:id — Full tesis detail with linked articles.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth({
    rateLimitKey: "jurisprudencia-tesis-detail",
    maxRequests: 60,
    requireSubscription: false,
  });
  if (auth.response) return auth.response;

  const { id } = await params;

  try {
    const tesis = await prisma.jurisprudence.findUnique({
      where: { id },
      select: {
        id: true,
        registroDigital: true,
        tipo: true,
        epoca: true,
        instancia: true,
        materia: true,
        tesisNum: true,
        rubro: true,
        texto: true,
        precedentes: true,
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

    if (!tesis) {
      return NextResponse.json(
        { error: "Tesis no encontrada" },
        { status: 404 }
      );
    }

    const linkedArticles = tesis.articleLinks.map((link) => ({
      id: link.article.id,
      articleNum: link.article.articleNum,
      codeId: link.article.codeId,
      codeName: link.article.legalCode.name,
      relevanceScore: link.relevanceScore,
    }));

    return NextResponse.json(
      {
        id: tesis.id,
        registroDigital: tesis.registroDigital,
        tipo: tesis.tipo,
        epoca: tesis.epoca,
        instancia: tesis.instancia,
        materia: tesis.materia,
        tesisNum: tesis.tesisNum,
        rubro: tesis.rubro,
        texto: tesis.texto,
        precedentes: tesis.precedentes,
        sourceUrl: tesis.sourceUrl,
        scrapedAt: tesis.scrapedAt.toISOString(),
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
    console.error("[api/jurisprudencia/tesis/id]", error);
    return NextResponse.json(
      { error: "Error al obtener tesis" },
      { status: 500 }
    );
  }
}
