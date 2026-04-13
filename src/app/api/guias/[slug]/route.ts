import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAuth } from "@/lib/api-auth";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  const auth = await requireAuth({
    rateLimitKey: "guias",
    maxRequests: 60,
    requireSubscription: false,
  });
  if (auth.response) return auth.response;

  const { slug } = await params;

  const guide = await prisma.legalGuide.findUnique({
    where: { slug },
    include: {
      topic: {
        select: { name: true, slug: true, practiceArea: true },
      },
    },
  });

  // Only return published or draft guides — not archived
  if (!guide || guide.status === "archived") {
    return NextResponse.json(
      { error: "Guía no encontrada" },
      { status: 404 }
    );
  }

  const result = {
    id: guide.id,
    title: guide.title,
    slug: guide.slug,
    content: guide.content,
    sections: guide.sections,
    articleCount: guide.articleCount,
    status: guide.status,
    topic: {
      name: guide.topic.name,
      slug: guide.topic.slug,
      practiceArea: guide.topic.practiceArea,
    },
  };

  return NextResponse.json(
    { guide: result },
    {
      headers: {
        "Cache-Control": "public, s-maxage=300, stale-while-revalidate=60",
      },
    }
  );
}
