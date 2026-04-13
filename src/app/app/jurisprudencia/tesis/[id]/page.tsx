"use client";

import { useEffect, useReducer, useCallback, useRef, use, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ExternalLink, Copy, Check } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AppBreadcrumb } from "@/components/app-breadcrumb";
import type { TesisDetail } from "@/types";

type State =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "loaded"; tesis: TesisDetail };

type Action =
  | { type: "fetch" }
  | { type: "success"; tesis: TesisDetail }
  | { type: "error"; message: string };

function reducer(_: State, action: Action): State {
  switch (action.type) {
    case "fetch":
      return { status: "loading" };
    case "success":
      return { status: "loaded", tesis: action.tesis };
    case "error":
      return { status: "error", message: action.message };
  }
}

export default function TesisDetailPage({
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
    const t = state.tesis;
    const parts = [
      t.rubro,
      "",
      t.texto,
      t.precedentes ? `\nPrecedentes:\n${t.precedentes}` : "",
      "",
      `— Tesis ${t.tesisNum || ""}, ${t.tipo}, ${t.epoca || ""}, ${t.instancia || ""}`,
      t.registroDigital ? `Registro digital: ${t.registroDigital}` : "",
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

    fetch(`/api/jurisprudencia/${id}`, { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error("No encontrada");
        return res.json();
      })
      .then((data) => {
        if (!controller.signal.aborted) dispatch({ type: "success", tesis: data });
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
        <span className="sr-only">Cargando tesis...</span>
        <div className="h-8 w-64 animate-pulse rounded bg-muted" />
        <div className="h-64 animate-pulse rounded-lg bg-muted" />
      </div>
    );
  }

  if (state.status === "error") {
    return (
      <div className="mx-auto max-w-4xl p-6 text-center">
        <p className="text-destructive">{state.message}</p>
        <Link href="/app/jurisprudencia" className="mt-4 inline-block text-sm text-primary underline">
          Volver a jurisprudencia
        </Link>
      </div>
    );
  }

  const { tesis } = state;
  const isJurisprudencia = tesis.tipo === "Jurisprudencia";

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <AppBreadcrumb
        segments={[
          { label: "Jurisprudencia", href: "/app/jurisprudencia" },
          { label: tesis.tesisNum || "Tesis" },
        ]}
      />

      {/* Tipo banner */}
      <div
        className={`rounded-lg px-4 py-2.5 text-sm font-medium ${
          isJurisprudencia
            ? "border border-primary/20 bg-primary/5 text-primary"
            : "border border-muted bg-muted/50 text-muted-foreground"
        }`}
      >
        {isJurisprudencia
          ? "Jurisprudencia — Criterio obligatorio para tribunales de menor jerarquia"
          : "Tesis aislada — Criterio orientador, no vinculante"}
      </div>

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
          <h1 className="text-lg font-bold leading-tight">{tesis.rubro}</h1>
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
      <div className="flex flex-wrap gap-2">
        <Badge variant={isJurisprudencia ? "default" : "secondary"}>
          {tesis.tipo}
        </Badge>
        {tesis.materia.map((m) => (
          <Badge key={m} variant="outline">{m}</Badge>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-4 rounded-lg border p-4 text-sm sm:grid-cols-4">
        {tesis.registroDigital && (
          <div>
            <p className="text-xs text-muted-foreground">Registro digital</p>
            <p className="font-medium">{tesis.registroDigital}</p>
          </div>
        )}
        {tesis.tesisNum && (
          <div>
            <p className="text-xs text-muted-foreground">Numero de tesis</p>
            <p className="font-medium">{tesis.tesisNum}</p>
          </div>
        )}
        {tesis.epoca && (
          <div>
            <p className="text-xs text-muted-foreground">Epoca</p>
            <p className="font-medium">{tesis.epoca}</p>
          </div>
        )}
        {tesis.instancia && (
          <div>
            <p className="text-xs text-muted-foreground">Instancia</p>
            <p className="font-medium">{tesis.instancia}</p>
          </div>
        )}
      </div>

      {/* Texto */}
      <div className="space-y-2">
        <h2 className="text-base font-semibold">Texto</h2>
        <div className="whitespace-pre-wrap rounded-lg border bg-muted/30 p-4 text-sm leading-relaxed">
          {tesis.texto}
        </div>
      </div>

      {/* Precedentes */}
      {tesis.precedentes && (
        <div className="space-y-2">
          <h2 className="text-base font-semibold">Precedentes</h2>
          <div className="whitespace-pre-wrap rounded-lg border bg-muted/30 p-4 text-sm leading-relaxed">
            {tesis.precedentes}
          </div>
        </div>
      )}

      {/* Source link */}
      {tesis.sourceUrl && (
        <a
          href={tesis.sourceUrl}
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
