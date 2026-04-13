import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAuth } from "@/lib/api-auth";

export async function GET(request: NextRequest) {
  const auth = await requireAuth({
    rateLimitKey: "conceptos",
    maxRequests: 60,
    requireSubscription: false,
  });
  if (auth.response) return auth.response;

  const { searchParams } = request.nextUrl;
  const q = searchParams.get("q")?.trim() || "";
  const practiceArea = searchParams.get("practiceArea");
  const topicId = searchParams.get("topicId");
  const page = Math.max(1, parseInt(searchParams.get("page") ?? "1", 10));
  const limit = Math.min(
    50,
    Math.max(1, parseInt(searchParams.get("limit") ?? "20", 10))
  );
  const skip = (page - 1) * limit;

  const where: Record<string, unknown> = {};
  if (q) {
    where.OR = [
      { name: { contains: q, mode: "insensitive" } },
      { definition: { contains: q, mode: "insensitive" } },
    ];
  }
  if (practiceArea) where.practiceArea = practiceArea;
  if (topicId) where.topicId = topicId;

  const [concepts, total] = await Promise.all([
    prisma.legalConcept.findMany({
      where,
      include: {
        topic: { select: { name: true } },
      },
      orderBy: { sourceCount: "desc" },
      skip,
      take: limit,
    }),
    prisma.legalConcept.count({ where }),
  ]);

  const totalPages = Math.ceil(total / limit);

  const result = concepts.map((c) => ({
    id: c.id,
    name: c.name,
    slug: c.slug,
    definition: c.definition,
    practiceArea: c.practiceArea,
    topicName: c.topic?.name ?? null,
    sourceCount: c.sourceCount,
  }));

  return NextResponse.json(
    { concepts: result, total, page, totalPages },
    {
      headers: {
        "Cache-Control": "public, s-maxage=300, stale-while-revalidate=60",
      },
    }
  );
}
