import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/api-auth";
import { prisma } from "@/lib/db";

/**
 * GET /api/cidh/:id — Single CIDH case detail
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth({
    rateLimitKey: "cidh-detail",
    maxRequests: 30,
  });
  if (auth.response) return auth.response;

  const { id } = await params;

  try {
    const cidhCase = await prisma.cidhCase.findUnique({
      where: { id },
      select: {
        id: true,
        caseName: true,
        caseNumber: true,
        country: true,
        decisionDate: true,
        caseType: true,
        summary: true,
        fullText: true,
        sourceUrl: true,
        scrapedAt: true,
      },
    });

    if (!cidhCase) {
      return NextResponse.json({ error: "Caso CIDH no encontrado" }, { status: 404 });
    }

    return NextResponse.json({
      id: cidhCase.id,
      caseName: cidhCase.caseName,
      caseNumber: cidhCase.caseNumber,
      country: cidhCase.country,
      decisionDate: cidhCase.decisionDate?.toISOString() || null,
      caseType: cidhCase.caseType,
      summary: cidhCase.summary,
      fullText: cidhCase.fullText,
      sourceUrl: cidhCase.sourceUrl,
      scrapedAt: cidhCase.scrapedAt.toISOString(),
    });
  } catch (error) {
    console.error("[api/cidh/id]", error);
    return NextResponse.json({ error: "Error al obtener caso CIDH" }, { status: 500 });
  }
}
