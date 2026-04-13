import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/api-auth";
import { prisma } from "@/lib/db";

// GET /api/expedientes/[id]/articulos?articleId=xxx
// Check if an article is bookmarked in this expediente
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const auth = await requireAuth({ rateLimitKey: "expediente-arts", maxRequests: 60 });
  if (auth.response) return auth.response;

  const articleId = request.nextUrl.searchParams.get("articleId");
  if (!articleId) {
    return NextResponse.json(
      { error: "articleId requerido" },
      { status: 400 }
    );
  }

  try {
    // Verify ownership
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

    const record = await prisma.caseArticle.findUnique({
      where: { caseId_articleId: { caseId: id, articleId } },
      select: { id: true },
    });

    return NextResponse.json({ bookmarked: !!record });
  } catch (error) {
    console.error("[expediente-arts/GET]", error);
    return NextResponse.json(
      { error: "Error al verificar" },
      { status: 500 }
    );
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const auth = await requireAuth({ rateLimitKey: "expediente-arts", maxRequests: 30 });
  if (auth.response) return auth.response;

  try {
    // Verify ownership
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

    const { articleId } = await request.json();

    const caseArticle = await prisma.caseArticle.upsert({
      where: { caseId_articleId: { caseId: id, articleId } },
      create: { caseId: id, articleId },
      update: {},
    });

    return NextResponse.json({ id: caseArticle.id }, { status: 201 });
  } catch (error) {
    console.error("[expediente-arts/POST]", error);
    return NextResponse.json(
      { error: "Error al guardar artículo" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const auth = await requireAuth({ rateLimitKey: "expediente-arts", maxRequests: 30 });
  if (auth.response) return auth.response;

  try {
    const articleId = request.nextUrl.searchParams.get("articleId");
    if (!articleId) {
      return NextResponse.json(
        { error: "articleId requerido" },
        { status: 400 }
      );
    }

    // Verify ownership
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

    await prisma.caseArticle.deleteMany({
      where: { caseId: id, articleId },
    });

    return NextResponse.json({ deleted: true });
  } catch (error) {
    console.error("[expediente-arts/DELETE]", error);
    return NextResponse.json(
      { error: "Error al eliminar artículo" },
      { status: 500 }
    );
  }
}
