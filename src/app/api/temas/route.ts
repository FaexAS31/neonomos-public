import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAuth } from "@/lib/api-auth";

export async function GET(request: NextRequest) {
  const auth = await requireAuth({
    rateLimitKey: "temas",
    maxRequests: 60,
    requireSubscription: false,
  });
  if (auth.response) return auth.response;

  const { searchParams } = request.nextUrl;
  const practiceArea = searchParams.get("practiceArea");
  const parentIdParam = searchParams.get("parentId");

  const where: Record<string, unknown> = {};
  if (practiceArea) where.practiceArea = practiceArea;

  // Default: root topics (parentId is null). Pass parentId=<uuid> for subtopics.
  if (!parentIdParam || parentIdParam === "null") {
    where.parentId = null;
  } else {
    where.parentId = parentIdParam;
  }

  const topics = await prisma.legalTopic.findMany({
    where,
    include: {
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
      _count: {
        select: { guides: true },
      },
    },
    orderBy: { sortOrder: "asc" },
  });

  const result = topics.map((t) => ({
    id: t.id,
    name: t.name,
    slug: t.slug,
    description: t.description,
    practiceArea: t.practiceArea,
    depth: t.depth,
    conceptCount: t.conceptCount,
    articleCount: t.articleCount,
    children: t.children,
    guideCount: t._count.guides,
  }));

  return NextResponse.json(
    { topics: result },
    {
      headers: {
        "Cache-Control": "public, s-maxage=300, stale-while-revalidate=60",
      },
    }
  );
}
