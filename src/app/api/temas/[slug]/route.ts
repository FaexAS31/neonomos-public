import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAuth } from "@/lib/api-auth";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  const auth = await requireAuth({
    rateLimitKey: "temas-detail",
    maxRequests: 60,
    requireSubscription: false,
  });
  if (auth.response) return auth.response;

  const { slug } = await params;

  const topic = await prisma.legalTopic.findUnique({
    where: { slug },
    include: {
      parent: { select: { name: true, slug: true } },
      children: {
        select: {
          id: true,
          name: true,
          slug: true,
          conceptCount: true,
          articleCount: true,
        },
        orderBy: { sortOrder: "asc" },
      },
      concepts: {
        select: {
          id: true,
          name: true,
          slug: true,
          definition: true,
          sourceCount: true,
        },
        orderBy: { sourceCount: "desc" },
        take: 20,
      },
      guides: {
        where: { status: "published" },
        select: {
          id: true,
          title: true,
          slug: true,
          articleCount: true,
        },
        orderBy: { createdAt: "desc" },
      },
    },
  });

  if (!topic) {
    return NextResponse.json(
      { error: "Tema no encontrado" },
      { status: 404 }
    );
  }

  const result = {
    id: topic.id,
    name: topic.name,
    slug: topic.slug,
    description: topic.description,
    practiceArea: topic.practiceArea,
    depth: topic.depth,
    conceptCount: topic.conceptCount,
    articleCount: topic.articleCount,
    parent: topic.parent,
    children: topic.children,
    concepts: topic.concepts.map((c) => ({
      id: c.id,
      name: c.name,
      slug: c.slug,
      definition: c.definition ? c.definition.slice(0, 200) : null,
      sourceCount: c.sourceCount,
    })),
    guides: topic.guides.map((g) => ({
      id: g.id,
      title: g.title,
      slug: g.slug,
      articleCount: g.articleCount,
    })),
  };

  return NextResponse.json(
    { topic: result },
    {
      headers: {
        "Cache-Control": "public, s-maxage=300, stale-while-revalidate=60",
      },
    }
  );
}
