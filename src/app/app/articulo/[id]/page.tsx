import type { Metadata } from "next";
import { prisma } from "@/lib/db";
import { ArticleViewerPage } from "./article-viewer-page";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const article = await prisma.article.findUnique({
    where: { id },
    select: { articleNum: true, codeId: true, chapter: true },
  });

  if (!article) {
    return { title: "Artículo no encontrado" };
  }

  return {
    title: `Art. ${article.articleNum} — ${article.chapter}`,
    description: `Artículo ${article.articleNum} del ${article.codeId}. Consulta el contenido, relaciones normativas e historial de versiones.`,
  };
}

export default async function ArticuloPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <ArticleViewerPage articleId={id} />;
}
