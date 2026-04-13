import { NextRequest, NextResponse } from "next/server";
import { z } from "zod/v4";
import { requireAuth } from "@/lib/api-auth";
import { prisma } from "@/lib/db";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const auth = await requireAuth({ rateLimitKey: "notas", maxRequests: 60 });
  if (auth.response) return auth.response;

  try {
    const articleId = request.nextUrl.searchParams.get("articleId");

    const notes = await prisma.articleNote.findMany({
      where: {
        caseId: id,
        expediente: { userId: auth.session.user.id },
        ...(articleId ? { articleId } : {}),
      },
      orderBy: [{ noteType: "asc" }, { startOffset: "asc" }, { createdAt: "desc" }],
    });

    return NextResponse.json({
      notes: notes.map((n) => ({
        id: n.id,
        noteType: n.noteType as "highlight" | "general" | "doctrine",
        selectedText: n.selectedText,
        startOffset: n.startOffset,
        endOffset: n.endOffset,
        noteContent: n.noteContent,
        color: n.color,
        doctrineAuthor: n.doctrineAuthor,
        doctrineWork: n.doctrineWork,
        doctrinePage: n.doctrinePage,
        createdAt: n.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error("[expediente-notas/GET]", error);
    return NextResponse.json(
      { error: "Error al cargar notas" },
      { status: 500 }
    );
  }
}

const createHighlightSchema = z.object({
  noteType: z.literal("highlight"),
  articleId: z.string().min(1),
  selectedText: z.string().min(1).max(5000),
  startOffset: z.number().int().min(0),
  endOffset: z.number().int().min(0),
  noteContent: z.string().max(10000).optional().default(""),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional().default("#fef08a"),
});

const createGeneralSchema = z.object({
  noteType: z.literal("general"),
  articleId: z.string().min(1),
  noteContent: z.string().min(1).max(10000),
});

const createDoctrineSchema = z.object({
  noteType: z.literal("doctrine"),
  articleId: z.string().min(1),
  noteContent: z.string().max(10000).optional().default(""),
  doctrineAuthor: z.string().min(1).max(500),
  doctrineWork: z.string().min(1).max(1000),
  doctrinePage: z.string().max(100).optional().default(""),
});

const createNoteSchema = z.discriminatedUnion("noteType", [
  createHighlightSchema,
  createGeneralSchema,
  createDoctrineSchema,
]);

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const auth = await requireAuth({ rateLimitKey: "notas", maxRequests: 30 });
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
    const parsed = createNoteSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Datos inválidos", details: parsed.error.issues },
        { status: 400 }
      );
    }

    const data = parsed.data;

    const note = await prisma.articleNote.create({
      data: {
        caseId: id,
        articleId: data.articleId,
        noteType: data.noteType,
        selectedText: data.noteType === "highlight" ? data.selectedText : null,
        startOffset: data.noteType === "highlight" ? data.startOffset : null,
        endOffset: data.noteType === "highlight" ? data.endOffset : null,
        noteContent: data.noteContent,
        color: data.noteType === "highlight" ? (data.color ?? "#fef08a") : "#e2e8f0",
        doctrineAuthor: data.noteType === "doctrine" ? data.doctrineAuthor : null,
        doctrineWork: data.noteType === "doctrine" ? data.doctrineWork : null,
        doctrinePage: data.noteType === "doctrine" ? (data.doctrinePage || null) : null,
      },
    });

    return NextResponse.json(
      {
        id: note.id,
        noteType: note.noteType as "highlight" | "general" | "doctrine",
        selectedText: note.selectedText,
        startOffset: note.startOffset,
        endOffset: note.endOffset,
        noteContent: note.noteContent,
        color: note.color,
        doctrineAuthor: note.doctrineAuthor,
        doctrineWork: note.doctrineWork,
        doctrinePage: note.doctrinePage,
        createdAt: note.createdAt.toISOString(),
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("[expediente-notas/POST]", error);
    return NextResponse.json(
      { error: "Error al crear nota" },
      { status: 500 }
    );
  }
}
