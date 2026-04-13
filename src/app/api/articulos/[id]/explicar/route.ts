import { NextRequest, NextResponse } from "next/server";
import { z } from "zod/v4";
import { prisma } from "@/lib/db";
import { requireAuth } from "@/lib/api-auth";
import { createAIStream, AI_MODEL } from "@/lib/ai-stream";
import { buildExplainMessages, type ExplainMode } from "@/lib/ai-prompts";
import { checkAIBudget } from "@/lib/ai-budget";

const bodySchema = z.object({
  mode: z.enum(["explain", "simplify", "practical", "followup"]),
  question: z.string().max(500).optional(),
});

/**
 * POST /api/articulos/[id]/explicar
 * AI explanation of a legal article. Streams SSE for new explanations, returns JSON for cached.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth({
    rateLimitKey: "explain",
    maxRequests: 5,
  });
  if (auth.response) return auth.response;

  const { id } = await params;

  const body = await request.json();
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0].message },
      { status: 400 }
    );
  }

  const { mode, question } = parsed.data;

  // Check daily AI budget before spending tokens
  const budget = await checkAIBudget(auth.session.user.id);
  if (!budget.allowed) {
    return NextResponse.json(
      { error: "Limite diario de IA alcanzado. Intenta manana." },
      { status: 429 }
    );
  }

  // Check OpenAI availability
  if (!process.env.OPENAI_API_KEY) {
    return NextResponse.json(
      { error: "Servicio de IA no configurado" },
      { status: 503 }
    );
  }

  try {
    // Check cache (skip for followup questions)
    if (mode !== "followup") {
      const cached = await prisma.articleExplanation.findUnique({
        where: { articleId_mode: { articleId: id, mode } },
      });
      if (cached) {
        return NextResponse.json({
          content: cached.content,
          cached: true,
          model: cached.model,
        });
      }
    }

    // Load article with context
    const article = await prisma.article.findUnique({
      where: { id },
      select: {
        articleNum: true,
        content: true,
        hierarchyPath: true,
        summary: true,
        codeId: true,
        legalCode: { select: { name: true } },
        jurisprudenceLinks: {
          take: 5,
          orderBy: { relevanceScore: "desc" },
          select: {
            jurisprudence: { select: { rubro: true } },
          },
        },
      },
    });

    if (!article) {
      return NextResponse.json(
        { error: "Articulo no encontrado" },
        { status: 404 }
      );
    }

    const messages = buildExplainMessages(mode as ExplainMode, {
      articleNum: article.articleNum,
      codeName: article.legalCode.name,
      hierarchyPath: article.hierarchyPath,
      content: article.content,
      summary: article.summary,
      jurisprudenceRubros: article.jurisprudenceLinks.map(
        (l) => l.jurisprudence.rubro
      ),
    }, question);

    const stream = createAIStream(messages, {
      signal: request.signal,
      onDone:
        mode !== "followup"
          ? async (text, tokenCount) => {
              // Cache the result
              await prisma.articleExplanation.upsert({
                where: { articleId_mode: { articleId: id, mode } },
                create: {
                  articleId: id,
                  mode,
                  content: text,
                  model: AI_MODEL,
                  tokenCount,
                },
                update: {
                  content: text,
                  model: AI_MODEL,
                  tokenCount,
                },
              });
            }
          : undefined,
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      },
    });
  } catch (error) {
    console.error("[api/articulos/id/explicar]", error);
    return NextResponse.json(
      { error: "Error al generar explicacion" },
      { status: 500 }
    );
  }
}
