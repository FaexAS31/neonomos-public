import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireAuth } from "@/lib/api-auth";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const auth = await requireAuth({ rateLimitKey: "expediente-detail", maxRequests: 60 });
  if (auth.response) return auth.response;

  try {
    const expediente = await prisma.expediente.findFirst({
      where: { id, userId: auth.session.user.id },
      include: {
        articles: {
          include: {
            article: {
              select: {
                id: true,
                articleNum: true,
                codeId: true,
                book: true,
                title: true,
                chapter: true,
              },
            },
          },
          orderBy: { addedAt: "desc" },
        },
        notes: {
          orderBy: { createdAt: "desc" },
          take: 20,
          include: {
            article: {
              select: { id: true, articleNum: true, codeId: true },
            },
          },
        },
        connections: {
          include: {
            sourceArticle: { select: { id: true, articleNum: true } },
            targetArticle: { select: { id: true, articleNum: true } },
          },
        },
        _count: { select: { articles: true, notes: true, connections: true } },
      },
    });

    if (!expediente) {
      return NextResponse.json(
        { error: "Expediente no encontrado" },
        { status: 404 }
      );
    }

    return NextResponse.json({
      id: expediente.id,
      name: expediente.name,
      description: expediente.description,
      status: expediente.status,
      isDefault: expediente.isDefault,
      createdAt: expediente.createdAt.toISOString(),
      articles: expediente.articles.map((ca) => ({
        id: ca.article.id,
        articleNum: ca.article.articleNum,
        codeId: ca.article.codeId,
        book: ca.article.book,
        title: ca.article.title,
        chapter: ca.article.chapter,
        addedAt: ca.addedAt.toISOString(),
      })),
      notes: expediente.notes.map((n) => ({
        id: n.id,
        articleId: n.articleId,
        articleNum: n.article.articleNum,
        codeId: n.article.codeId,
        selectedText: n.selectedText,
        noteContent: n.noteContent,
        color: n.color,
        createdAt: n.createdAt.toISOString(),
      })),
      connections: expediente.connections.map((c) => ({
        id: c.id,
        sourceArticleId: c.sourceArticleId,
        sourceArticleNum: c.sourceArticle.articleNum,
        targetArticleId: c.targetArticleId,
        targetArticleNum: c.targetArticle.articleNum,
        note: c.note,
      })),
      counts: expediente._count,
    });
  } catch (error) {
    console.error("[api/expedientes/id]", error);
    return NextResponse.json(
      { error: "Error al cargar expediente" },
      { status: 500 }
    );
  }
}

const patchSchema = z.object({
  name: z
    .string()
    .min(1)
    .max(200)
    .transform((s) => s.trim())
    .optional(),
  description: z
    .string()
    .max(1000)
    .optional()
    .nullable()
    .transform((s) => s?.trim() || null),
  status: z.enum(["active", "canceled"]).optional(),
});

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const auth = await requireAuth({ rateLimitKey: "expediente-update", maxRequests: 20 });
  if (auth.response) return auth.response;

  try {
    const body = await request.json();
    const parsed = patchSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0].message },
        { status: 400 }
      );
    }

    // Block archiving the default expediente
    if (parsed.data.status === "canceled") {
      const target = await prisma.expediente.findFirst({
        where: { id, userId: auth.session.user.id },
        select: { isDefault: true },
      });
      if (target?.isDefault) {
        return NextResponse.json(
          { error: "No se puede archivar el expediente predeterminado" },
          { status: 400 }
        );
      }
    }

    const data: Record<string, unknown> = {};
    if (parsed.data.name !== undefined) data.name = parsed.data.name;
    if (parsed.data.description !== undefined)
      data.description = parsed.data.description;
    if (parsed.data.status !== undefined) data.status = parsed.data.status;

    const result = await prisma.expediente.updateMany({
      where: { id, userId: auth.session.user.id },
      data,
    });

    return NextResponse.json({ updated: result.count });
  } catch (error) {
    console.error("[api/expedientes/id]", error);
    return NextResponse.json(
      { error: "Error al actualizar expediente" },
      { status: 500 }
    );
  }
}
