import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAuth } from "@/lib/api-auth";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  const auth = await requireAuth({
    rateLimitKey: "conceptos-detail",
    maxRequests: 60,
    requireSubscription: false,
  });
  if (auth.response) return auth.response;

  const { slug } = await params;

  const concept = await prisma.legalConcept.findUnique({
    where: { slug },
    include: {
      topic: { select: { name: true, slug: true } },
      articleLinks: {
        include: {
          article: {
            select: {
              id: true,
              articleNum: true,
              codeId: true,
              legalCode: { select: { name: true } },
            },
          },
        },
        orderBy: { relevance: "desc" },
        take: 20,
      },
      jurisprudenceLinks: {
        include: {
          jurisprudence: {
            select: {
              id: true,
              rubro: true,
              tipo: true,
              registroDigital: true,
            },
          },
        },
        orderBy: { relevance: "desc" },
        take: 10,
      },
    },
  });

  if (!concept) {
    return NextResponse.json(
      { error: "Concepto no encontrado" },
      { status: 404 }
    );
  }

  const result = {
    id: concept.id,
    name: concept.name,
    slug: concept.slug,
    definition: concept.definition,
    practiceArea: concept.practiceArea,
    sourceCount: concept.sourceCount,
    topic: concept.topic,
    articles: concept.articleLinks.map((link) => ({
      id: link.article.id,
      articleNum: link.article.articleNum,
      codeId: link.article.codeId,
      codeName: link.article.legalCode.name,
      relevance: link.relevance,
      context: link.context,
    })),
    jurisprudence: concept.jurisprudenceLinks.map((link) => ({
      id: link.jurisprudence.id,
      rubro: link.jurisprudence.rubro,
      tipo: link.jurisprudence.tipo,
      registroDigital: link.jurisprudence.registroDigital,
      relevance: link.relevance,
    })),
  };

  return NextResponse.json(
    { concept: result },
    {
      headers: {
        "Cache-Control": "public, s-maxage=300, stale-while-revalidate=60",
      },
    }
  );
}
