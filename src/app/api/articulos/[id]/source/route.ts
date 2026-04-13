import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAuth } from "@/lib/api-auth";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth({
    rateLimitKey: "source-document",
    maxRequests: 20,
    requireSubscription: false,
  });
  if (auth.response) return auth.response;

  const { id } = await params;
  const raw = request.nextUrl.searchParams.get("raw") === "true";

  try {
    const article = await prisma.article.findUnique({
      where: { id },
      select: {
        id: true,
        sourceUrl: true,
        sourcePageNum: true,
        verificationStatus: true,
        lastVerifiedAt: true,
        sourceDocumentId: true,
        sourceFragment: true,
      },
    });

    if (!article) {
      return NextResponse.json(
        { error: "Articulo no encontrado" },
        { status: 404 }
      );
    }

    // If no source document stored, return metadata only
    if (!article.sourceDocumentId) {
      return NextResponse.json(
        {
          articleId: article.id,
          sourceUrl: article.sourceUrl,
          sourcePageNum: article.sourcePageNum,
          verificationStatus: article.verificationStatus,
          lastVerifiedAt: article.lastVerifiedAt?.toISOString() ?? null,
          sourceFragment: article.sourceFragment,
          hasRawContent: false,
        },
        {
          headers: {
            "Cache-Control": "private, s-maxage=3600",
          },
        }
      );
    }

    const sourceDoc = await prisma.sourceDocument.findUnique({
      where: { id: article.sourceDocumentId },
      select: {
        id: true,
        sourceUrl: true,
        fetchedAt: true,
        checksum: true,
        sourceType: true,
        contentSize: true,
        rawContent: raw,
      },
    });

    if (!sourceDoc) {
      return NextResponse.json(
        {
          articleId: article.id,
          sourceUrl: article.sourceUrl,
          sourcePageNum: article.sourcePageNum,
          verificationStatus: article.verificationStatus,
          lastVerifiedAt: article.lastVerifiedAt?.toISOString() ?? null,
          sourceFragment: article.sourceFragment,
          hasRawContent: false,
        },
        {
          headers: {
            "Cache-Control": "private, s-maxage=3600",
          },
        }
      );
    }

    // Guard against excessively large source documents (50 MB)
    if (sourceDoc.contentSize > 50 * 1024 * 1024) {
      return NextResponse.json(
        { error: "Documento fuente demasiado grande" },
        { status: 413 }
      );
    }

    // Raw binary response for PDF/HTML viewer
    if (raw && sourceDoc.rawContent) {
      const contentType =
        sourceDoc.sourceType === "pdf"
          ? "application/pdf"
          : "text/html; charset=utf-8";
      return new NextResponse(sourceDoc.rawContent, {
        headers: {
          "Content-Type": contentType,
          "Content-Disposition": `inline; filename="source.${sourceDoc.sourceType}"`,
          "Content-Length": String(sourceDoc.contentSize),
          "Cache-Control": "private, s-maxage=3600",
        },
      });
    }

    // JSON response with base64-encoded content
    return NextResponse.json(
      {
        articleId: article.id,
        sourceUrl: sourceDoc.sourceUrl,
        sourcePageNum: article.sourcePageNum,
        verificationStatus: article.verificationStatus,
        lastVerifiedAt: article.lastVerifiedAt?.toISOString() ?? null,
        sourceFragment: article.sourceFragment,
        hasRawContent: true,
        document: {
          id: sourceDoc.id,
          sourceUrl: sourceDoc.sourceUrl,
          fetchedAt: sourceDoc.fetchedAt.toISOString(),
          checksum: sourceDoc.checksum,
          sourceType: sourceDoc.sourceType,
          contentSize: sourceDoc.contentSize,
        },
      },
      {
        headers: {
          "Cache-Control": "private, s-maxage=3600",
        },
      }
    );
  } catch (error) {
    console.error("[api/articulos/id/source]", error);
    return NextResponse.json(
      { error: "Error al cargar documento fuente" },
      { status: 500 }
    );
  }
}
