import { NextRequest, NextResponse } from "next/server";
import { z } from "zod/v4";
import { prisma } from "@/lib/db";
import { requireAuth } from "@/lib/api-auth";
import { createAIStream } from "@/lib/ai-stream";
import { buildArgumentDraftMessages } from "@/lib/ai-prompts";
import { checkAIBudget } from "@/lib/ai-budget";

const bodySchema = z.object({
  argumentType: z.enum(["claim", "defense", "constitutional", "procedural"]).default("claim"),
  description: z.string().min(1).max(2000).transform((s) => s.trim()),
});

/**
 * POST /api/expedientes/[id]/argumentos/generar
 * AI-drafted argument based on case articles + jurisprudence. Streams SSE.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth({
    rateLimitKey: "arg-generate",
    maxRequests: 3,
  });
  if (auth.response) return auth.response;

  const { id } = await params;

  if (!process.env.OPENAI_API_KEY) {
    return NextResponse.json(
      { error: "Servicio de IA no configurado" },
      { status: 503 }
    );
  }

  // Check daily AI budget
  const budget = await checkAIBudget(auth.session.user.id);
  if (!budget.allowed) {
    return NextResponse.json(
      { error: "Limite diario de IA alcanzado. Intenta manana." },
      { status: 429 }
    );
  }

  try {
    const body = await request.json();
    const parsed = bodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0].message },
        { status: 400 }
      );
    }

    // Verify ownership + load case articles
    const expediente = await prisma.expediente.findFirst({
      where: { id, userId: auth.session.user.id },
      include: {
        articles: {
          include: {
            article: {
              select: {
                articleNum: true,
                content: true,
                codeId: true,
                legalCode: { select: { name: true } },
                jurisprudenceLinks: {
                  take: 3,
                  orderBy: { relevanceScore: "desc" },
                  select: {
                    jurisprudence: {
                      select: { rubro: true, tipo: true },
                    },
                  },
                },
              },
            },
          },
          take: 10,
        },
      },
    });

    if (!expediente) {
      return NextResponse.json(
        { error: "Expediente no encontrado" },
        { status: 404 }
      );
    }

    const articles = expediente.articles.map((ca) => ({
      articleNum: ca.article.articleNum,
      codeName: ca.article.legalCode.name,
      content: ca.article.content,
    }));

    const jurisprudence = expediente.articles.flatMap((ca) =>
      ca.article.jurisprudenceLinks.map((l) => ({
        rubro: l.jurisprudence.rubro,
        tipo: l.jurisprudence.tipo,
      }))
    );

    const messages = buildArgumentDraftMessages(
      parsed.data.description,
      articles,
      jurisprudence,
      parsed.data.argumentType
    );

    const stream = createAIStream(messages, { signal: request.signal });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      },
    });
  } catch (error) {
    console.error("[api/expedientes/id/argumentos/generar]", error);
    return NextResponse.json(
      { error: "Error al generar argumento" },
      { status: 500 }
    );
  }
}
