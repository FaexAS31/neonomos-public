import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAuth } from "@/lib/api-auth";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth({ rateLimitKey: "siblings", maxRequests: 60 });
  if (auth.response) return auth.response;

  const { id } = await params;

  try {
    // Get the current article to find its chapter
    const article = await prisma.article.findUnique({
      where: { id },
      select: { codeId: true, chapter: true, articleNum: true },
    });

    if (!article) {
      return NextResponse.json({ prev: null, next: null });
    }

    // Find sibling articles in same code + chapter, ordered by article_num
    const siblings = await prisma.article.findMany({
      where: {
        codeId: article.codeId,
        chapter: article.chapter,
      },
      select: { id: true, articleNum: true },
      orderBy: { articleNum: "asc" },
    });

    const currentIdx = siblings.findIndex((s) => s.id === id);

    return NextResponse.json({
      prev: currentIdx > 0 ? siblings[currentIdx - 1] : null,
      next:
        currentIdx < siblings.length - 1 ? siblings[currentIdx + 1] : null,
    });
  } catch (error) {
    console.error("[api/articulos/siblings]", error);
    return NextResponse.json({ prev: null, next: null });
  }
}
