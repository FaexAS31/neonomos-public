"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { ResearchWorkspace } from "@/components/research-workspace";
import { ErrorBoundary } from "@/components/error-boundary";

function BuscarContent() {
  const searchParams = useSearchParams();
  const query = searchParams.get("q") || undefined;
  const codeId = searchParams.get("codeId") || undefined;

  return (
    <ErrorBoundary>
      <ResearchWorkspace initialQuery={query} initialCodeId={codeId} />
    </ErrorBoundary>
  );
}

export default function BuscarPage() {
  return (
    <Suspense
      fallback={<div className="h-96 animate-pulse rounded-lg bg-muted" />}
    >
      <BuscarContent />
    </Suspense>
  );
}
