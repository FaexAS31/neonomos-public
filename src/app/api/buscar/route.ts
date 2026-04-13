import { NextRequest, NextResponse } from "next/server";
import { fullTextSearch } from "@/lib/fulltext-search";
import { requireAuth } from "@/lib/api-auth";
import { checkAIBudget } from "@/lib/ai-budget";

/**
 * Primary search endpoint.
 * Default: PostgreSQL full-text search (no external dependencies).
 * Optional: ?mode=semantic for OpenAI-powered semantic search (requires OPENAI_API_KEY).
 */
export async function GET(request: NextRequest) {
  const auth = await requireAuth({
    rateLimitKey: "buscar",
    maxRequests: 20,
  });
  if (auth.response) return auth.response;

  const q = request.nextUrl.searchParams.get("q");
  const codeId = request.nextUrl.searchParams.get("codeId") || undefined;
  const mode = request.nextUrl.searchParams.get("mode") || "fulltext";

  if (!q || q.trim().length === 0 || q.length > 500) {
    return NextResponse.json(
      { error: "Parametro de busqueda requerido (max. 500 caracteres)" },
      { status: 400 }
    );
  }

  try {
    if (mode === "semantic" && process.env.OPENAI_API_KEY) {
      // Check daily AI budget before calling OpenAI
      const budget = await checkAIBudget(auth.session.user.id);
      if (!budget.allowed) {
        // Fall back to full-text search instead of blocking
        const fallback = await fullTextSearch(q, codeId);
        return NextResponse.json(fallback);
      }
      // Dynamic import to avoid loading OpenAI module when not needed
      const { generateEmbedding } = await import("@/lib/embeddings");
      const { semanticSearch } = await import("@/lib/search");
      const embedding = await generateEmbedding(q);
      const results = await semanticSearch(embedding, codeId);
      return NextResponse.json(results, {
        headers: {
          "Cache-Control": "private, s-maxage=30, stale-while-revalidate=120",
        },
      });
    }

    // Default: full-text search (always works, no external deps)
    const results = await fullTextSearch(q, codeId);

    return NextResponse.json(results, {
      headers: {
        "Cache-Control": "private, s-maxage=30, stale-while-revalidate=120",
      },
    });
  } catch (error) {
    console.error("[api/buscar]", error);
    return NextResponse.json(
      { error: "Error en la busqueda" },
      { status: 500 }
    );
  }
}
