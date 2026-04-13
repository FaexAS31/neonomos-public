"use client";

import { use, useEffect, useReducer, useCallback, useState } from "react";
import Link from "next/link";
import {
  Briefcase,
  FileText,
  StickyNote,
  GitBranch,
  Trash2,
  Archive,
  Download,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { useExpedienteContext } from "@/contexts/expediente-context";
import { AppBreadcrumb } from "@/components/app-breadcrumb";
import { ArgumentBuilder } from "@/components/argument-builder";

type ExpedienteDetail = {
  id: string;
  name: string;
  description: string | null;
  status: string;
  isDefault: boolean;
  articles: {
    id: string;
    articleNum: string;
    codeId: string;
    book: string;
    title: string;
    chapter: string;
    addedAt: string;
  }[];
  notes: {
    id: string;
    articleId: string;
    articleNum: string;
    codeId: string;
    selectedText: string;
    noteContent: string;
    color: string;
    createdAt: string;
  }[];
  connections: {
    id: string;
    sourceArticleId: string;
    sourceArticleNum: string;
    targetArticleId: string;
    targetArticleNum: string;
    note: string | null;
  }[];
  counts: { articles: number; notes: number; connections: number };
};

type State = {
  data: ExpedienteDetail | null;
  loading: boolean;
  error: string | null;
};

type Action =
  | { type: "fetch" }
  | { type: "success"; data: ExpedienteDetail }
  | { type: "error"; error: string };

function reducer(_state: State, action: Action): State {
  switch (action.type) {
    case "fetch":
      return { data: null, loading: true, error: null };
    case "success":
      return { data: action.data, loading: false, error: null };
    case "error":
      return { data: null, loading: false, error: action.error };
  }
}

function formatCodeId(codeId: string): string {
  return codeId
    .replace(/_bc$/, "")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export default function ExpedienteDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const { archiveCase } = useExpedienteContext();
  const [exporting, setExporting] = useState(false);
  const [state, dispatch] = useReducer(reducer, {
    data: null,
    loading: true,
    error: null,
  });

  useEffect(() => {
    let cancelled = false;
    dispatch({ type: "fetch" });

    fetch(`/api/expedientes/${id}`)
      .then((res) => {
        if (!res.ok) throw new Error("No encontrado");
        return res.json();
      })
      .then((data) => {
        if (!cancelled) dispatch({ type: "success", data });
      })
      .catch((e) => {
        if (!cancelled) dispatch({ type: "error", error: e.message });
      });

    return () => {
      cancelled = true;
    };
  }, [id]);

  const handleExport = useCallback(async () => {
    setExporting(true);
    try {
      const res = await fetch(`/api/expedientes/${id}/export`);
      if (!res.ok) {
        const body = await res.json();
        window.alert(body.error || "Error al exportar");
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download =
        res.headers.get("Content-Disposition")?.match(/filename="(.+)"/)?.[1] ||
        "expediente.pdf";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      window.alert("Error al exportar expediente");
    } finally {
      setExporting(false);
    }
  }, [id]);

  const removeArticle = useCallback(
    async (articleId: string) => {
      await fetch(
        `/api/expedientes/${id}/articulos?articleId=${articleId}`,
        { method: "DELETE" }
      );
      dispatch({
        type: "success",
        data: {
          ...state.data!,
          articles: state.data!.articles.filter((a) => a.id !== articleId),
        },
      });
    },
    [id, state.data]
  );

  const removeConnection = useCallback(
    async (connectionId: string) => {
      await fetch(
        `/api/expedientes/${id}/conexiones?connectionId=${connectionId}`,
        { method: "DELETE" }
      );
      dispatch({
        type: "success",
        data: {
          ...state.data!,
          connections: state.data!.connections.filter(
            (c) => c.id !== connectionId
          ),
        },
      });
    },
    [id, state.data]
  );

  if (state.loading) {
    return (
      <div className="mx-auto max-w-4xl space-y-4">
        <div className="h-8 w-48 animate-pulse rounded bg-muted" />
        <div className="h-64 animate-pulse rounded-lg bg-muted" />
      </div>
    );
  }

  if (state.error || !state.data) {
    return (
      <Card className="mx-auto max-w-4xl">
        <CardContent className="py-12 text-center">
          <p className="text-sm text-muted-foreground">
            {state.error || "Expediente no encontrado"}
          </p>
        </CardContent>
      </Card>
    );
  }

  const { data } = state;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <AppBreadcrumb
        segments={[
          { label: "Expedientes", href: "/app/expedientes" },
          { label: data.name },
        ]}
      />
      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Briefcase className="h-5 w-5 text-primary" />
            <h1 className="text-xl font-bold">{data.name}</h1>
          </div>
          {data.description && (
            <p className="mt-1 text-sm text-muted-foreground">
              {data.description}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5"
            onClick={handleExport}
            disabled={exporting || data.articles.length === 0}
          >
            <Download className="h-3.5 w-3.5" />
            {exporting ? "Exportando..." : "Exportar PDF"}
          </Button>
          {!data.isDefault && (
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5 text-muted-foreground"
              onClick={() => {
                if (window.confirm("¿Cerrar este expediente? Podrás reabrirlo después.")) {
                  archiveCase(id);
                }
              }}
            >
              <Archive className="h-3.5 w-3.5" />
              Cerrar expediente
            </Button>
          )}
        </div>
      </div>

      {/* Artículos guardados */}
      <div className="space-y-3">
        <h2 className="flex items-center gap-2 text-base font-semibold">
          <FileText className="h-4 w-4" />
          Artículos guardados ({data.articles.length})
        </h2>
        {data.articles.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Agrega artículos desde su vista de detalle con el botón &quot;Agregar al expediente&quot;.
          </p>
        ) : (
          <div className="virtual-list space-y-2">
            {data.articles.map((a) => (
              <Card key={a.id}>
                <CardContent className="flex items-center justify-between py-3">
                  <Link
                    href={`/app/articulo/${a.id}`}
                    className="flex items-center gap-3 hover:underline"
                  >
                    <span className="text-sm font-medium">
                      Art. {a.articleNum}
                    </span>
                    <Badge variant="secondary" className="text-xs">
                      {formatCodeId(a.codeId)}
                    </Badge>
                    <span className="text-xs text-muted-foreground">
                      {a.chapter}
                    </span>
                  </Link>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-9 w-9 text-muted-foreground"
                    aria-label={`Quitar artículo ${a.articleNum} del expediente`}
                    onClick={() => {
                      if (window.confirm(`¿Quitar Art. ${a.articleNum} de este expediente?`)) {
                        removeArticle(a.id);
                      }
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>

      <Separator />

      {/* Notas recientes */}
      <div className="space-y-3">
        <h2 className="flex items-center gap-2 text-base font-semibold">
          <StickyNote className="h-4 w-4" />
          Notas recientes ({data.notes.length})
        </h2>
        {data.notes.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Selecciona texto en cualquier artículo para agregar notas.
          </p>
        ) : (
          <div className="virtual-list space-y-2">
            {data.notes.map((n) => (
              <Card key={n.id}>
                <CardContent className="py-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <Link
                        href={`/app/articulo/${n.articleId}`}
                        className="text-xs font-medium text-primary hover:underline"
                      >
                        Art. {n.articleNum} —{" "}
                        {formatCodeId(n.codeId)}
                      </Link>
                      <p
                        className="mt-1 rounded px-1 text-xs italic text-muted-foreground"
                        style={{ backgroundColor: n.color + "40" }}
                      >
                        &ldquo;{n.selectedText.slice(0, 100)}
                        {n.selectedText.length > 100 ? "..." : ""}&rdquo;
                      </p>
                      <p className="mt-1 text-sm">{n.noteContent}</p>
                    </div>
                    <span className="shrink-0 text-[10px] text-muted-foreground">
                      {new Date(n.createdAt).toLocaleDateString("es-MX", {
                        month: "short",
                        day: "numeric",
                      })}
                    </span>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>

      <Separator />

      {/* Argumentos */}
      <ArgumentBuilder caseId={id} />

      <Separator />

      {/* Conexiones personales */}
      <div className="space-y-3">
        <h2 className="flex items-center gap-2 text-base font-semibold">
          <GitBranch className="h-4 w-4" />
          Conexiones personales ({data.connections.length})
        </h2>
        {data.connections.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Aún no has creado conexiones entre artículos para este caso.
          </p>
        ) : (
          <div className="virtual-list space-y-2">
            {data.connections.map((c) => (
              <Card key={c.id}>
                <CardContent className="flex items-center justify-between py-3">
                  <div className="flex items-center gap-2 text-sm">
                    <Link
                      href={`/app/articulo/${c.sourceArticleId}`}
                      className="font-medium hover:underline"
                    >
                      Art. {c.sourceArticleNum}
                    </Link>
                    <span className="text-muted-foreground">→</span>
                    <Link
                      href={`/app/articulo/${c.targetArticleId}`}
                      className="font-medium hover:underline"
                    >
                      Art. {c.targetArticleNum}
                    </Link>
                    {c.note && (
                      <span className="text-xs text-muted-foreground">
                        — {c.note}
                      </span>
                    )}
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-9 w-9 text-muted-foreground"
                    aria-label="Quitar conexión"
                    onClick={() => {
                      if (window.confirm("¿Quitar esta conexión del expediente?")) {
                        removeConnection(c.id);
                      }
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
