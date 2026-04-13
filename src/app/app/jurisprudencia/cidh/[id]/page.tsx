"use client";

import { useEffect, useReducer, useCallback, useRef, use, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ExternalLink, Copy, Check } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AppBreadcrumb } from "@/components/app-breadcrumb";
import type { CidhCaseDetail } from "@/types";

type State =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "loaded"; caso: CidhCaseDetail };

type Action =
  | { type: "fetch" }
  | { type: "success"; caso: CidhCaseDetail }
  | { type: "error"; message: string };

function reducer(_: State, action: Action): State {
  switch (action.type) {
    case "fetch":
      return { status: "loading" };
    case "success":
      return { status: "loaded", caso: action.caso };
    case "error":
      return { status: "error", message: action.message };
  }
}

export default function CidhDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const router = useRouter();
  const [state, dispatch] = useReducer(reducer, { status: "loading" });
  const [copied, setCopied] = useState(false);
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);

  // Cleanup timer on unmount
  useEffect(() => () => clearTimeout(copiedTimerRef.current), []);

  const handleCopy = useCallback(async () => {
    if (state.status !== "loaded") return;
    const c = state.caso;
    const parts = [
      c.caseName,
      "",
      c.summary ? `Resumen: ${c.summary}` : "",
      "",
      c.fullText,
      "",
      `— Caso ${c.caseNumber || ""}, ${c.country || ""}, ${c.caseType || ""}`,
      c.decisionDate
        ? `Fecha: ${new Date(c.decisionDate).toLocaleDateString("es-MX")}`
        : "",
    ].filter(Boolean).join("\n");

    try {
      await navigator.clipboard.writeText(parts);
      setCopied(true);
      clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = setTimeout(() => setCopied(false), 2000);
    } catch { /* clipboard not available */ }
  }, [state]);

  useEffect(() => {
    const controller = new AbortController();
    dispatch({ type: "fetch" });

    fetch(`/api/cidh/${id}`, { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error("No encontrado");
        return res.json();
      })
      .then((data) => {
        if (!controller.signal.aborted) dispatch({ type: "success", caso: data });
      })
      .catch((err) => {
        if (err.name === "AbortError") return;
        dispatch({ type: "error", message: err.message });
      });

    return () => { controller.abort(); };
  }, [id]);

  if (state.status === "loading") {
    return (
      <div className="mx-auto max-w-4xl space-y-4 p-6" role="status" aria-busy="true">
        <span className="sr-only">Cargando caso...</span>
        <div className="h-8 w-64 animate-pulse rounded bg-muted" />
        <div className="h-64 animate-pulse rounded-lg bg-muted" />
      </div>
    );
  }

  if (state.status === "error") {
    return (
      <div className="mx-auto max-w-4xl p-6 text-center">
        <p className="text-destructive">{state.message}</p>
        <Link href="/app/jurisprudencia?tab=cidh" className="mt-4 inline-block text-sm text-primary underline">
          Volver a jurisprudencia
        </Link>
      </div>
    );
  }

  const { caso } = state;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <AppBreadcrumb
        segments={[
          { label: "Jurisprudencia", href: "/app/jurisprudencia?tab=cidh" },
          { label: caso.caseName },
        ]}
      />

      <div className="flex items-center gap-3">
        <Button
          variant="ghost"
          size="icon"
          onClick={() => router.back()}
          aria-label="Volver"
        >
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div className="min-w-0 flex-1">
          <h1 className="text-lg font-bold leading-tight">{caso.caseName}</h1>
        </div>
        <Button
          variant="ghost"
          size="icon"
          onClick={handleCopy}
          aria-label={copied ? "Copiado al portapapeles" : "Copiar al portapapeles"}
          className="shrink-0"
        >
          {copied ? <Check className="h-4 w-4 text-green-600" /> : <Copy className="h-4 w-4" />}
        </Button>
      </div>

      {/* Metadata */}
      <div className="grid grid-cols-2 gap-4 rounded-lg border p-4 text-sm sm:grid-cols-4">
        {caso.caseNumber && (
          <div>
            <p className="text-xs text-muted-foreground">Numero de caso</p>
            <p className="font-medium">{caso.caseNumber}</p>
          </div>
        )}
        {caso.country && (
          <div>
            <p className="text-xs text-muted-foreground">Pais</p>
            <p className="font-medium">{caso.country}</p>
          </div>
        )}
        {caso.caseType && (
          <div>
            <p className="text-xs text-muted-foreground">Tipo</p>
            <Badge variant="outline">{caso.caseType}</Badge>
          </div>
        )}
        {caso.decisionDate && (
          <div>
            <p className="text-xs text-muted-foreground">Fecha de decision</p>
            <p className="font-medium">
              {new Date(caso.decisionDate).toLocaleDateString("es-MX", {
                year: "numeric",
                month: "long",
                day: "numeric",
              })}
            </p>
          </div>
        )}
      </div>

      {/* Summary */}
      {caso.summary && (
        <div className="space-y-2">
          <h2 className="text-base font-semibold">Resumen</h2>
          <div className="rounded-lg border-l-2 border-l-blue-500 bg-blue-50/50 px-4 py-3 dark:bg-blue-950/20">
            <p className="text-sm leading-relaxed">{caso.summary}</p>
          </div>
        </div>
      )}

      {/* Full text */}
      <div className="space-y-2">
        <h2 className="text-base font-semibold">Texto completo</h2>
        <div className="whitespace-pre-wrap rounded-lg border bg-muted/30 p-4 text-sm leading-relaxed">
          {caso.fullText}
        </div>
      </div>

      {/* Source link */}
      {caso.sourceUrl && (
        <a
          href={caso.sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 text-sm text-primary underline"
        >
          Ver fuente original
          <ExternalLink className="h-3.5 w-3.5" />
        </a>
      )}
    </div>
  );
}
