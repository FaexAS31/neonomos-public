import { NextRequest, NextResponse } from "next/server";
import { z } from "zod/v4";
import { prisma } from "@/lib/db";
import { requireAuth } from "@/lib/api-auth";

type RouteParams = { params: Promise<{ id: string; argId: string }> };

/**
 * PATCH /api/expedientes/[id]/argumentos/[argId] — update argument
 * DELETE /api/expedientes/[id]/argumentos/[argId] — delete argument
 */
export async function PATCH(request: NextRequest, { params }: RouteParams) {
  const auth = await requireAuth({
    rateLimitKey: "argumentos-update",
    maxRequests: 30,
  });
  if (auth.response) return auth.response;

  const { id, argId } = await params;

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

    const body = await request.json();
    const patchSchema = z.object({
      title: z.string().min(1).max(300).transform((s) => s.trim()).optional(),
      content: z.string().max(50000).optional(),
      argumentType: z.enum(["claim", "defense", "constitutional", "procedural"]).optional(),
      status: z.enum(["draft", "review", "final"]).optional(),
      position: z.number().int().min(0).optional(),
    });

    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0].message },
        { status: 400 }
      );
    }

    const data: Record<string, unknown> = {};
    if (parsed.data.title !== undefined) data.title = parsed.data.title;
    if (parsed.data.content !== undefined) data.content = parsed.data.content;
    if (parsed.data.argumentType !== undefined) data.argumentType = parsed.data.argumentType;
    if (parsed.data.status !== undefined) data.status = parsed.data.status;
    if (parsed.data.position !== undefined) data.position = parsed.data.position;

    const updated = await prisma.caseArgument.updateMany({
      where: { id: argId, caseId: id },
      data,
    });

    if (updated.count === 0) {
      return NextResponse.json(
        { error: "Argumento no encontrado" },
        { status: 404 }
      );
    }

    return NextResponse.json({ updated: updated.count });
  } catch (error) {
    console.error("[api/expedientes/id/argumentos/argId] PATCH", error);
    return NextResponse.json(
      { error: "Error al actualizar argumento" },
      { status: 500 }
    );
  }
}

export async function DELETE(_request: NextRequest, { params }: RouteParams) {
  const auth = await requireAuth({
    rateLimitKey: "argumentos-delete",
    maxRequests: 20,
  });
  if (auth.response) return auth.response;

  const { id, argId } = await params;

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

    const deleted = await prisma.caseArgument.deleteMany({
      where: { id: argId, caseId: id },
    });

    if (deleted.count === 0) {
      return NextResponse.json(
        { error: "Argumento no encontrado" },
        { status: 404 }
      );
    }

    return NextResponse.json({ deleted: deleted.count });
  } catch (error) {
    console.error("[api/expedientes/id/argumentos/argId] DELETE", error);
    return NextResponse.json(
      { error: "Error al eliminar argumento" },
      { status: 500 }
    );
  }
}
