"use client";

import { Suspense } from "react";
import { useEffect, useMemo, useReducer, useCallback } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { History } from "lucide-react";
import { useLegalCodes } from "@/hooks/use-legal-codes";
import { AppBreadcrumb } from "@/components/app-breadcrumb";

type Change = {
  id: string;
  changeType: "added" | "modified" | "unknown";
  versionNumber: number;
  detectedAt: string;
  effectiveDate: string | null;
  article: {
    id: string;
    articleNum: string;
    codeId: string;
    hierarchyPath: string;
  };
  changedFields: string[];
  decree: {
    id: string;
    decreeNumber: string | null;
    publishDate: string;
    description: string | null;
  } | null;
};

type Pagination = {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
};

const CHANGE_TYPE_CONFIG = {
  added: { label: "Nuevo", variant: "default" as const },
  modified: { label: "Modificado", variant: "secondary" as const },
  unknown: { label: "Cambio detectado", variant: "outline" as const },
};

function CambiosContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { codes } = useLegalCodes();
  const codeNameMap = useMemo(
    () => new Map(codes.map((c) => [c.id, c.name])),
    [codes]
  );

  // Read state from URL
  const page = Number(searchParams.get("page")) || 1;
  const codeFilter = searchParams.get("codeId") || "";

  type FetchState = {
    changes: Change[];
    pagination: Pagination | null;
    loading: boolean;
  };
  type FetchAction =
    | { type: "fetch" }
    | { type: "success"; changes: Change[]; pagination: Pagination | null }
    | { type: "error" };

  const [{ changes, pagination, loading }, dispatch] = useReducer(
    (_state: FetchState, action: FetchAction): FetchState => {
      switch (action.type) {
        case "fetch":
          return { changes: [], pagination: null, loading: true };
        case "success":
          return { changes: action.changes, pagination: action.pagination, loading: false };
        case "error":
          return { changes: [], pagination: null, loading: false };
      }
    },
    { changes: [], pagination: null, loading: true }
  );

  // URL update helpers
  const updateParams = useCallback(
    (updates: Record<string, string>) => {
      const params = new URLSearchParams(searchParams.toString());
      for (const [key, value] of Object.entries(updates)) {
        if (value) params.set(key, value);
        else params.delete(key);
      }
      router.replace(`?${params.toString()}`, { scroll: false });
    },
    [router, searchParams]
  );

  useEffect(() => {
    let cancelled = false;
    dispatch({ type: "fetch" });
    const params = new URLSearchParams({ page: String(page), limit: "20" });
    if (codeFilter) params.set("codeId", codeFilter);

    fetch(`/api/cambios?${params}`)
      .then((res) => res.json())
      .then((data) => {
        if (cancelled) return;
        dispatch({
          type: "success",
          changes: data.changes || [],
          pagination: data.pagination || null,
        });
      })
      .catch(() => {
        if (!cancelled) dispatch({ type: "error" });
      });

    return () => { cancelled = true; };
  }, [page, codeFilter]);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <AppBreadcrumb segments={[{ label: "Cambios Detectados" }]} />
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Cambios Detectados</h1>
          <p className="text-sm text-muted-foreground">
            Reformas y actualizaciones detectadas en la legislacion
          </p>
        </div>
        <select
          value={codeFilter}
          onChange={(e) => {
            updateParams({ codeId: e.target.value, page: "" });
          }}
          aria-label="Filtrar por código legal"
          className="rounded-md border border-input bg-background px-3 py-1.5 text-sm"
        >
          <option value="">Todos los códigos</option>
          {codes.map((code) => (
            <option key={code.id} value={code.id}>
              {code.name}
            </option>
          ))}
        </select>
      </div>

      {loading && (
        <div className="space-y-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-24 animate-pulse rounded-lg bg-muted" />
          ))}
        </div>
      )}

      {!loading && changes.length === 0 && (
        <Card>
          <CardContent className="py-16 text-center">
            <History className="mx-auto mb-4 h-10 w-10 text-muted-foreground/40" />
            <p className="font-medium">Sin cambios detectados</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Los cambios aparecerán aquí cuando el sistema detecte
              actualizaciones en la legislación de Baja California.
            </p>
          </CardContent>
        </Card>
      )}

      {!loading && changes.length > 0 && (
        <div className="space-y-3">
          {changes.map((change) => {
            const config = CHANGE_TYPE_CONFIG[change.changeType];
            return (
              <Card key={change.id}>
                <CardHeader className="pb-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1">
                      <CardTitle className="text-base">
                        <Link
                          href={`/app/articulo/${change.article.id}`}
                          className="hover:underline"
                        >
                          Art. {change.article.articleNum}
                        </Link>
                      </CardTitle>
                      <CardDescription>
                        {codeNameMap.get(change.article.codeId) || change.article.codeId}
                        {" — "}
                        {change.article.hierarchyPath}
                      </CardDescription>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant={config.variant}>{config.label}</Badge>
                      <span className="text-xs text-muted-foreground">
                        v{change.versionNumber}
                      </span>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="pt-0">
                  <div className="flex items-center gap-4 text-xs text-muted-foreground">
                    <span>
                      Detectado:{" "}
                      {new Date(change.detectedAt).toLocaleDateString("es-MX", {
                        year: "numeric",
                        month: "long",
                        day: "numeric",
                      })}
                    </span>
                    {change.effectiveDate && (
                      <span>
                        Vigente desde:{" "}
                        {new Date(change.effectiveDate).toLocaleDateString("es-MX")}
                      </span>
                    )}
                    {change.decree && (
                      <span>
                        Decreto: {change.decree.decreeNumber || "S/N"}
                      </span>
                    )}
                    {change.changedFields.length > 0 && (
                      <span>
                        Campos: {change.changedFields.join(", ")}
                      </span>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Pagination */}
      {pagination && pagination.totalPages > 1 && (
        <div className="flex items-center justify-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1}
            onClick={() => updateParams({ page: String(page - 1) })}
          >
            Anterior
          </Button>
          <span className="text-sm text-muted-foreground">
            Página {pagination.page} de {pagination.totalPages}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= pagination.totalPages}
            onClick={() => updateParams({ page: String(page + 1) })}
          >
            Siguiente
          </Button>
        </div>
      )}
    </div>
  );
}

export default function CambiosPage() {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-lg bg-muted" />}>
      <CambiosContent />
    </Suspense>
  );
}
