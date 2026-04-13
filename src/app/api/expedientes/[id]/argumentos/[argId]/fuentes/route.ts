import { NextRequest, NextResponse } from "next/server";
import { z } from "zod/v4";
import { prisma } from "@/lib/db";
import { requireAuth } from "@/lib/api-auth";

type RouteParams = { params: Promise<{ id: string; argId: string }> };

/**
 * POST /api/expedientes/[id]/argumentos/[argId]/fuentes — add source to argument
 * DELETE /api/expedientes/[id]/argumentos/[argId]/fuentes?sourceId=xxx — remove source
 */
export async function POST(request: NextRequest, { params }: RouteParams) {
  const auth = await requireAuth({
    rateLimitKey: "arg-sources",
    maxRequests: 30,
  });
  if (auth.response) return auth.response;

  const { id, argId } = await params;

  try {
    // Verify ownership chain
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

    const argument = await prisma.caseArgument.findFirst({
      where: { id: argId, caseId: id },
      select: { id: true },
    });
    if (!argument) {
      return NextResponse.json(
        { error: "Argumento no encontrado" },
        { status: 404 }
      );
    }

    const body = await request.json();
    const addSchema = z.object({
      sourceType: z.enum(["article", "jurisprudence", "cidh", "custom"]),
      sourceId: z.string().min(1),
      excerpt: z.string().max(2000).optional(),
    });

    const parsed = addSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0].message },
        { status: 400 }
      );
    }

    // Get max position
    const last = await prisma.argumentSource.findFirst({
      where: { argumentId: argId },
      orderBy: { position: "desc" },
      select: { position: true },
    });

    const source = await prisma.argumentSource.create({
      data: {
        argumentId: argId,
        sourceType: parsed.data.sourceType,
        sourceId: parsed.data.sourceId,
        excerpt: parsed.data.excerpt ?? null,
        position: (last?.position ?? -1) + 1,
      },
    });

    return NextResponse.json(
      {
        id: source.id,
        sourceType: source.sourceType,
        sourceId: source.sourceId,
        excerpt: source.excerpt,
        position: source.position,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("[api/.../fuentes] POST", error);
    return NextResponse.json(
      { error: "Error al agregar fuente" },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest, { params }: RouteParams) {
  const auth = await requireAuth({
    rateLimitKey: "arg-sources",
    maxRequests: 30,
  });
  if (auth.response) return auth.response;

  const { id, argId } = await params;
  const sourceId = new URL(request.url).searchParams.get("sourceId");

  if (!sourceId) {
    return NextResponse.json(
      { error: "sourceId requerido" },
      { status: 400 }
    );
  }

  try {
    // Verify ownership chain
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

    const deleted = await prisma.argumentSource.deleteMany({
      where: {
        id: sourceId,
        argumentId: argId,
        argument: { caseId: id },
      },
    });

    return NextResponse.json({ deleted: deleted.count });
  } catch (error) {
    console.error("[api/.../fuentes] DELETE", error);
    return NextResponse.json(
      { error: "Error al eliminar fuente" },
      { status: 500 }
    );
  }
}
