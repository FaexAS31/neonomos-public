import { NextRequest, NextResponse } from "next/server";
import { z } from "zod/v4";
import { requireAuth } from "@/lib/api-auth";
import { prisma } from "@/lib/db";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const auth = await requireAuth({ rateLimitKey: "conexiones", maxRequests: 60 });
  if (auth.response) return auth.response;

  try {
    const connections = await prisma.caseConnection.findMany({
      where: {
        caseId: id,
        expediente: { userId: auth.session.user.id },
      },
      include: {
        sourceArticle: { select: { id: true, articleNum: true } },
        targetArticle: { select: { id: true, articleNum: true } },
      },
    });

    return NextResponse.json({
      connections: connections.map((c) => ({
        id: c.id,
        sourceArticleId: c.sourceArticleId,
        sourceArticleNum: c.sourceArticle.articleNum,
        targetArticleId: c.targetArticleId,
        targetArticleNum: c.targetArticle.articleNum,
        note: c.note,
      })),
    });
  } catch (error) {
    console.error("[expediente-conex/GET]", error);
    return NextResponse.json(
      { error: "Error al cargar conexiones" },
      { status: 500 }
    );
  }
}

const createConnectionSchema = z.object({
  sourceArticleId: z.string().min(1),
  targetArticleId: z.string().min(1),
  note: z.string().max(5000).optional(),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const auth = await requireAuth({ rateLimitKey: "conexiones", maxRequests: 30 });
  if (auth.response) return auth.response;

  try {
    const expediente = await prisma.expediente.findFirst({
      where: { id, userId: auth.session.user.id },
      select: { id: true },
    });
    if (!expediente) {
      return NextResponse.json(
        { error: "Expediente no encontrado" },
        { status: 404 }
      );
    }

    const body = await request.json();
    const parsed = createConnectionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Datos inválidos", details: parsed.error.issues },
        { status: 400 }
      );
    }

    const { sourceArticleId, targetArticleId, note } = parsed.data;

    const connection = await prisma.caseConnection.upsert({
      where: {
        caseId_sourceArticleId_targetArticleId: {
          caseId: id,
          sourceArticleId,
          targetArticleId,
        },
      },
      create: { caseId: id, sourceArticleId, targetArticleId, note: note || null },
      update: { note: note || null },
      include: {
        sourceArticle: { select: { id: true, articleNum: true } },
        targetArticle: { select: { id: true, articleNum: true } },
      },
    });

    return NextResponse.json(
      {
        id: connection.id,
        sourceArticleId: connection.sourceArticleId,
        sourceArticleNum: connection.sourceArticle.articleNum,
        targetArticleId: connection.targetArticleId,
        targetArticleNum: connection.targetArticle.articleNum,
        note: connection.note,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("[expediente-conex/POST]", error);
    return NextResponse.json(
      { error: "Error al crear conexión" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const auth = await requireAuth({ rateLimitKey: "conexiones", maxRequests: 30 });
  if (auth.response) return auth.response;

  try {
    const connectionId = request.nextUrl.searchParams.get("connectionId");
    if (!connectionId) {
      return NextResponse.json(
        { error: "connectionId requerido" },
        { status: 400 }
      );
    }

    const expediente = await prisma.expediente.findFirst({
      where: { id, userId: auth.session.user.id },
      select: { id: true },
    });
    if (!expediente) {
      return NextResponse.json(
        { error: "Expediente no encontrado" },
        { status: 404 }
      );
    }

    await prisma.caseConnection.deleteMany({
      where: { id: connectionId, caseId: id },
    });

    return NextResponse.json({ deleted: true });
  } catch (error) {
    console.error("[expediente-conex/DELETE]", error);
    return NextResponse.json(
      { error: "Error al eliminar conexión" },
      { status: 500 }
    );
  }
}
