import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAuth } from "@/lib/api-auth";
import {
  generateExpedientePdf,
  type ExportData,
  type ExportArticle,
  type ExportNote,
  type ExportArgument,
  type ExportConnection,
} from "@/lib/pdf-export";

const MAX_ARTICLES = 200;

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const auth = await requireAuth({
    rateLimitKey: "export",
    maxRequests: 5,
  });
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
                content: true,
                summary: true,
              },
            },
          },
        },
        notes: {
          orderBy: { createdAt: "asc" },
          include: {
            article: {
              select: { id: true, articleNum: true, codeId: true },
            },
          },
        },
        connections: {
          include: {
            sourceArticle: { select: { articleNum: true, codeId: true } },
            targetArticle: { select: { articleNum: true, codeId: true } },
          },
        },
        arguments: {
          orderBy: { position: "asc" },
          include: {
            sources: { orderBy: { position: "asc" } },
          },
        },
      },
    });

    if (!expediente) {
      return NextResponse.json(
        { error: "Expediente no encontrado" },
        { status: 404 }
      );
    }

    if (expediente.articles.length === 0) {
      return NextResponse.json(
        { error: "El expediente no tiene artículos para exportar" },
        { status: 400 }
      );
    }

    if (expediente.articles.length > MAX_ARTICLES) {
      return NextResponse.json(
        { error: `Demasiados artículos para exportar (máximo ${MAX_ARTICLES})` },
        { status: 400 }
      );
    }

    // Resolve code names
    const uniqueCodeIds = [
      ...new Set(expediente.articles.map((ca) => ca.article.codeId)),
    ];
    const codes = await prisma.legalCode.findMany({
      where: { id: { in: uniqueCodeIds } },
      select: { id: true, name: true },
    });
    const codeNameMap = new Map(codes.map((c) => [c.id, c.name]));

    // Index notes by articleId
    const notesByArticleId = new Map<string, ExportNote[]>();
    for (const n of expediente.notes) {
      const key = n.articleId;
      if (!notesByArticleId.has(key)) notesByArticleId.set(key, []);
      const noteType = n.noteType === "highlight" ? "highlight" : n.noteType === "doctrine" ? "doctrine" : "general";
      notesByArticleId.get(key)!.push({
        noteType,
        selectedText: n.selectedText,
        noteContent: n.noteContent,
        doctrineAuthor: n.doctrineAuthor,
        doctrineWork: n.doctrineWork,
        doctrinePage: n.doctrinePage,
      });
    }

    // Group articles by law name
    const articlesByLaw = new Map<string, ExportArticle[]>();
    for (const ca of expediente.articles) {
      const a = ca.article;
      const codeName = codeNameMap.get(a.codeId) || a.codeId;
      if (!articlesByLaw.has(codeName)) articlesByLaw.set(codeName, []);
      articlesByLaw.get(codeName)!.push({
        articleNum: a.articleNum,
        codeName,
        book: a.book,
        title: a.title,
        chapter: a.chapter,
        content: a.content,
        summary: a.summary,
        notes: notesByArticleId.get(a.id) || [],
      });
    }

    // Build connections with resolved code names
    const connections: ExportConnection[] = expediente.connections.map((c) => ({
      sourceArticleNum: c.sourceArticle.articleNum,
      sourceCodeName:
        codeNameMap.get(c.sourceArticle.codeId) || c.sourceArticle.codeId,
      targetArticleNum: c.targetArticle.articleNum,
      targetCodeName:
        codeNameMap.get(c.targetArticle.codeId) || c.targetArticle.codeId,
      note: c.note,
    }));

    // Build arguments
    const exportArguments: ExportArgument[] = expediente.arguments.map((arg) => ({
      title: arg.title,
      argumentType: arg.argumentType,
      content: arg.content,
      status: arg.status,
      sources: arg.sources.map((s) => ({
        sourceType: s.sourceType,
        excerpt: s.excerpt,
      })),
    }));

    const exportDate = new Date().toLocaleDateString("es-MX", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });

    const exportData: ExportData = {
      expedienteName: expediente.name,
      description: expediente.description,
      exportDate,
      articleCount: expediente.articles.length,
      noteCount: expediente.notes.length,
      connectionCount: expediente.connections.length,
      articlesByLaw,
      arguments: exportArguments,
      connections,
    };

    const buffer = await generateExpedientePdf(exportData);

    const safeName = expediente.name
      .replace(/[^a-zA-Z0-9áéíóúñÁÉÍÓÚÑ\s-]/g, "")
      .replace(/\s+/g, "_")
      .slice(0, 50);
    const dateStr = new Date().toISOString().slice(0, 10);
    const filename = `expediente_${safeName}_${dateStr}.pdf`;

    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("[api/expedientes/id/export]", error);
    return NextResponse.json(
      { error: "Error al exportar expediente" },
      { status: 500 }
    );
  }
}
