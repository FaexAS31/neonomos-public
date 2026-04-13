"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { ArticleViewer } from "@/components/article-viewer";
import { ErrorBoundary } from "@/components/error-boundary";

function BackToSearchLink() {
  const searchParams = useSearchParams();
  const fromSearch = searchParams.get("from") === "search";
  const searchQuery = searchParams.get("q") || "";

  if (!fromSearch) return null;

  return (
    <Link
      href={`/app/buscar?q=${encodeURIComponent(searchQuery)}`}
      className="mb-3 inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
    >
      <ArrowLeft className="h-3.5 w-3.5" />
      Volver a resultados
    </Link>
  );
}

export function ArticleViewerPage({ articleId }: { articleId: string }) {
  return (
    <div className="animate-fade-in">
      <Suspense>
        <BackToSearchLink />
      </Suspense>
      <ErrorBoundary>
        <ArticleViewer articleId={articleId} />
      </ErrorBoundary>
    </div>
  );
}
