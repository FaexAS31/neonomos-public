import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { requireAuth } from "@/lib/api-auth";
import { prisma } from "@/lib/db";

const updateNoteSchema = z.object({
  noteContent: z.string().max(10000).optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  doctrineAuthor: z.string().max(500).optional(),
  doctrineWork: z.string().max(1000).optional(),
  doctrinePage: z.string().max(100).optional(),
});

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ noteId: string }> }
) {
  const { noteId } = await params;
  const auth = await requireAuth({ rateLimitKey: "notas-update", maxRequests: 30 });
  if (auth.response) return auth.response;

  try {
    // Verify ownership through expediente
    const note = await prisma.articleNote.findUnique({
      where: { id: noteId },
      include: { expediente: { select: { userId: true } } },
    });
    if (!note || note.expediente.userId !== auth.session.user.id) {
      return NextResponse.json(
        { error: "Nota no encontrada" },
        { status: 404 }
      );
    }

    const body = await request.json();
    const parsed = updateNoteSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Datos inválidos", details: parsed.error.issues },
        { status: 400 }
      );
    }

    const data: Record<string, unknown> = {};
    if (parsed.data.noteContent !== undefined) data.noteContent = parsed.data.noteContent;
    if (parsed.data.color !== undefined) data.color = parsed.data.color;
    if (parsed.data.doctrineAuthor !== undefined) data.doctrineAuthor = parsed.data.doctrineAuthor;
    if (parsed.data.doctrineWork !== undefined) data.doctrineWork = parsed.data.doctrineWork;
    if (parsed.data.doctrinePage !== undefined) data.doctrinePage = parsed.data.doctrinePage;

    await prisma.articleNote.update({
      where: { id: noteId },
      data,
    });

    return NextResponse.json({ updated: true });
  } catch (error) {
    console.error("[notas/PATCH]", error);
    return NextResponse.json(
      { error: "Error al actualizar nota" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ noteId: string }> }
) {
  const { noteId } = await params;
  const auth = await requireAuth({ rateLimitKey: "notas-update", maxRequests: 30 });
  if (auth.response) return auth.response;

  try {
    const note = await prisma.articleNote.findUnique({
      where: { id: noteId },
      include: { expediente: { select: { userId: true } } },
    });
    if (!note || note.expediente.userId !== auth.session.user.id) {
      return NextResponse.json(
        { error: "Nota no encontrada" },
        { status: 404 }
      );
    }

    await prisma.articleNote.delete({ where: { id: noteId } });

    return NextResponse.json({ deleted: true });
  } catch (error) {
    console.error("[notas/DELETE]", error);
    return NextResponse.json(
      { error: "Error al eliminar nota" },
      { status: 500 }
    );
  }
}
