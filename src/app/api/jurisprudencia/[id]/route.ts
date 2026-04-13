import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/api-auth";
import { prisma } from "@/lib/db";

/**
 * GET /api/jurisprudencia/:id — Single tesis detail
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth({
    rateLimitKey: "jurisprudencia-detail",
    maxRequests: 30,
  });
  if (auth.response) return auth.response;

  const { id } = await params;

  try {
    const tesis = await prisma.jurisprudence.findUnique({
      where: { id },
      select: {
        id: true,
        registroDigital: true,
        tipo: true,
        epoca: true,
        instancia: true,
        materia: true,
        tesisNum: true,
        rubro: true,
        texto: true,
        precedentes: true,
        sourceUrl: true,
        scrapedAt: true,
      },
    });

    if (!tesis) {
      return NextResponse.json({ error: "Tesis no encontrada" }, { status: 404 });
    }

    return NextResponse.json({
      id: tesis.id,
      registroDigital: tesis.registroDigital,
      tipo: tesis.tipo,
      epoca: tesis.epoca,
      instancia: tesis.instancia,
      materia: tesis.materia,
      tesisNum: tesis.tesisNum,
      rubro: tesis.rubro,
      texto: tesis.texto,
      precedentes: tesis.precedentes,
      sourceUrl: tesis.sourceUrl,
      scrapedAt: tesis.scrapedAt.toISOString(),
    });
  } catch (error) {
    console.error("[api/jurisprudencia/id]", error);
    return NextResponse.json({ error: "Error al obtener tesis" }, { status: 500 });
  }
}
