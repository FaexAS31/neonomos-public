import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAuth } from "@/lib/api-auth";

export async function GET(request: Request) {
  const auth = await requireAuth({ rateLimitKey: "codigos", maxRequests: 30, requireSubscription: false });
  if (auth.response) return auth.response;

  const { searchParams } = new URL(request.url);
  const jurisdiction = searchParams.get("jurisdiction");

  try {
    const codes = await prisma.legalCode.findMany({
      where: {
        isActive: true,
        ...(jurisdiction ? { jurisdiction } : {}),
      },
      select: {
        id: true,
        name: true,
        jurisdiction: true,
        codeType: true,
        articleCount: true,
        lastScrapedAt: true,
        lastChangedAt: true,
        sourceUrl: true,
      },
      orderBy: [{ codeType: "asc" }, { articleCount: "desc" }],
    });

    return NextResponse.json(
      { codes },
      {
        headers: {
          "Cache-Control":
            "public, s-maxage=600, stale-while-revalidate=1200",
        },
      }
    );
  } catch (error) {
    console.error("[api/codigos]", error);
    return NextResponse.json(
      { error: "Error al cargar códigos" },
      { status: 500 }
    );
  }
}
