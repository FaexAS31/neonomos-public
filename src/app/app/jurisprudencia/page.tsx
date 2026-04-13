"use client";

import { Suspense } from "react";
import { useEffect, useReducer, useCallback, useMemo, useRef } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Search, Scale, Globe, AlertCircle, RotateCcw } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { AppBreadcrumb } from "@/components/app-breadcrumb";
import type { TesisListItem, CidhCaseListItem } from "@/types";

type Tab = "tesis" | "cidh";

interface PageState {
  tab: Tab;
  tesis: TesisListItem[];
  cidh: CidhCaseListItem[];
  total: number;
  pageCount: number;
  loading: boolean;
  errorMessage: string;
}

type PageAction =
  | { type: "fetch" }
  | { type: "tesis_success"; items: TesisListItem[]; total: number; pageCount: number }
  | { type: "cidh_success"; items: CidhCaseListItem[]; total: number; pageCount: number }
  | { type: "error"; message: string }
  | { type: "set_tab"; tab: Tab };

function pageReducer(state: PageState, action: PageAction): PageState {
  switch (action.type) {
    case "fetch":
      return { ...state, loading: true, errorMessage: "" };
    case "tesis_success":
      return { ...state, tesis: action.items, total: action.total, pageCount: action.pageCount, loading: false };
    case "cidh_success":
      return { ...state, cidh: action.items, total: action.total, pageCount: action.pageCount, loading: false };
    case "error":
      return { ...state, loading: false, errorMessage: action.message };
    case "set_tab":
      return { ...state, tab: action.tab, tesis: [], cidh: [], total: 0, pageCount: 0, errorMessage: "" };
  }
}

const TIPO_OPTIONS = ["Jurisprudencia", "Tesis aislada"];
const MATERIA_OPTIONS = ["Penal", "Civil", "Administrativa", "Laboral", "Constitucional", "Comun"];
const INSTANCIA_OPTIONS = [
  "Pleno",
  "Primera Sala",
  "Segunda Sala",
  "Plenos Regionales",
  "Tribunales Colegiados de Circuito",
];

/* ── Card ────────────────────────────────────────────── */

function TesisCard({ tesis }: { tesis: TesisListItem }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex items-start justify-between gap-2">
          <div className="space-y-1 min-w-0">
            <CardTitle className="text-base leading-snug">
              <Link
                href={`/app/jurisprudencia/tesis/${tesis.id}`}
                className="line-clamp-2 hover:underline"
              >
                {tesis.rubro}
              </Link>
            </CardTitle>
            <CardDescription className="text-xs">
              {[tesis.tesisNum, tesis.epoca, tesis.instancia]
                .filter(Boolean)
                .join(" — ")}
            </CardDescription>
          </div>
          <Badge
            variant={tesis.tipo === "Jurisprudencia" ? "default" : "secondary"}
            className="shrink-0"
          >
            {tesis.tipo}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="pt-0">
        <div className="flex flex-wrap gap-1.5">
          {tesis.materia.map((m) => (
            <Badge key={m} variant="outline" className="text-[10px]">
              {m}
            </Badge>
          ))}
          <span className="ml-auto text-xs text-muted-foreground">
            Reg. {tesis.registroDigital}
          </span>
        </div>
      </CardContent>
    </Card>
  );
}

/* ── Grouped results ─────────────────────────────────── */

function TesisResultList({
  tesis,
  showGroupHeaders,
}: {
  tesis: TesisListItem[];
  showGroupHeaders: boolean;
}) {
  if (!showGroupHeaders) {
    return (
      <div className="space-y-3">
        {tesis.map((t) => (
          <TesisCard key={t.id} tesis={t} />
        ))}
      </div>
    );
  }

  const jurisprudencias = tesis.filter((t) => t.tipo === "Jurisprudencia");
  const aisladas = tesis.filter((t) => t.tipo !== "Jurisprudencia");

  return (
    <div className="space-y-6">
      {jurisprudencias.length > 0 && (
        <section>
          <div className="mb-3 flex items-center gap-2">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-foreground">
              Jurisprudencia
            </h2>
            <Badge variant="default" className="text-[10px]">
              {jurisprudencias.length}
            </Badge>
            <span className="text-xs text-muted-foreground">— Criterio obligatorio</span>
          </div>
          <div className="space-y-3">
            {jurisprudencias.map((t) => (
              <TesisCard key={t.id} tesis={t} />
            ))}
          </div>
        </section>
      )}

      {jurisprudencias.length > 0 && aisladas.length > 0 && (
        <div className="relative">
          <div className="absolute inset-0 flex items-center">
            <div className="w-full border-t" />
          </div>
          <div className="relative flex justify-center">
            <span className="bg-background px-3 text-xs text-muted-foreground">
              Tesis aisladas — Criterio orientador
            </span>
          </div>
        </div>
      )}

      {aisladas.length > 0 && (
        <section>
          {!jurisprudencias.length && (
            <div className="mb-3 flex items-center gap-2">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-foreground">
                Tesis aisladas
              </h2>
              <Badge variant="secondary" className="text-[10px]">
                {aisladas.length}
              </Badge>
              <span className="text-xs text-muted-foreground">— Criterio orientador</span>
            </div>
          )}
          <div className="space-y-3">
            {aisladas.map((t) => (
              <TesisCard key={t.id} tesis={t} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

/* ── Main content ────────────────────────────────────── */

function JurisprudenciaContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const abortRef = useRef<AbortController | null>(null);

  const tab = (searchParams.get("tab") as Tab) || "tesis";
  const q = searchParams.get("q") || "";
  const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
  const tipo = searchParams.get("tipo") || "Jurisprudencia";
  const materia = searchParams.get("materia") || "";
  const instancia = searchParams.get("instancia") || "";
  const country = searchParams.get("country") || "";

  const [state, dispatch] = useReducer(pageReducer, {
    tab,
    tesis: [],
    cidh: [],
    total: 0,
    pageCount: 0,
    loading: true,
    errorMessage: "",
  });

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

  // Fetch data with AbortController
  useEffect(() => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    dispatch({ type: "fetch" });

    const params = new URLSearchParams({ page: String(page), limit: "20" });
    if (q) params.set("q", q);

    const url = tab === "tesis"
      ? (() => {
          if (tipo && tipo !== "todos") params.set("tipo", tipo);
          if (materia) params.set("materia", materia);
          if (instancia) params.set("instancia", instancia);
          return `/api/jurisprudencia?${params}`;
        })()
      : (() => {
          if (country) params.set("country", country);
          return `/api/cidh?${params}`;
        })();

    fetch(url, { signal: controller.signal })
      .then((res) => {
        if (!res.ok) {
          if (res.status === 429) throw new Error("Demasiadas solicitudes. Intenta en un momento.");
          if (res.status === 401) throw new Error("Sesion expirada. Recarga la pagina.");
          throw new Error("Error al cargar datos.");
        }
        return res.json();
      })
      .then((data) => {
        if (controller.signal.aborted) return;
        if (tab === "tesis") {
          dispatch({
            type: "tesis_success",
            items: data.items || [],
            total: data.total || 0,
            pageCount: data.pageCount || 0,
          });
        } else {
          dispatch({
            type: "cidh_success",
            items: data.items || [],
            total: data.total || 0,
            pageCount: data.pageCount || 0,
          });
        }
      })
      .catch((err) => {
        if (err.name === "AbortError") return;
        dispatch({ type: "error", message: err.message });
      });

    return () => { controller.abort(); };
  }, [tab, q, page, tipo, materia, instancia, country]);

  const handleSearch = useCallback(
    (e: React.FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const formData = new FormData(e.currentTarget);
      const query = (formData.get("q") as string)?.trim() || "";
      updateParams({ q: query, page: "" });
    },
    [updateParams]
  );

  const handleRetry = useCallback(() => {
    // Re-trigger by toggling a value — simplest: set page to current page
    updateParams({ page: String(page) });
  }, [updateParams, page]);

  const uniqueCountries = useMemo(() => {
    const set = new Set(state.cidh.map((c) => c.country).filter(Boolean) as string[]);
    return Array.from(set).sort();
  }, [state.cidh]);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (tab === "tesis") {
      if (tipo && tipo !== "todos") count++;
      if (materia) count++;
      if (instancia) count++;
    } else {
      if (country) count++;
    }
    if (q) count++;
    return count;
  }, [tab, tipo, materia, instancia, country, q]);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <AppBreadcrumb segments={[{ label: "Jurisprudencia" }]} />

      <div>
        <h1 className="text-2xl font-bold">Jurisprudencia</h1>
        <p className="text-sm text-muted-foreground">
          Tesis del Semanario Judicial de la Federacion y casos de la CIDH
        </p>
      </div>

      {/* Tabs */}
      <div role="tablist" aria-label="Tipo de jurisprudencia" className="flex gap-1 rounded-lg border p-1">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "tesis"}
          aria-controls="panel-tesis"
          onClick={() => updateParams({ tab: "tesis", page: "", tipo: "", materia: "", instancia: "", country: "" })}
          className={`flex flex-1 items-center justify-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors ${
            tab === "tesis"
              ? "bg-primary text-primary-foreground"
              : "text-muted-foreground hover:bg-muted"
          }`}
        >
          <Scale className="h-4 w-4" />
          Tesis SCJN
          {!state.loading && tab === "tesis" && state.total > 0 && (
            <span className="text-[10px] opacity-70">({state.total.toLocaleString("es-MX")})</span>
          )}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "cidh"}
          aria-controls="panel-cidh"
          onClick={() => updateParams({ tab: "cidh", page: "", tipo: "", materia: "", instancia: "", country: "" })}
          className={`flex flex-1 items-center justify-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors ${
            tab === "cidh"
              ? "bg-primary text-primary-foreground"
              : "text-muted-foreground hover:bg-muted"
          }`}
        >
          <Globe className="h-4 w-4" />
          CIDH
          {!state.loading && tab === "cidh" && state.total > 0 && (
            <span className="text-[10px] opacity-70">({state.total.toLocaleString("es-MX")})</span>
          )}
        </button>
      </div>

      {/* Search */}
      <form onSubmit={handleSearch} className="flex flex-col gap-2 sm:flex-row" aria-label="Buscar jurisprudencia">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            key={q}
            name="q"
            defaultValue={q}
            placeholder={tab === "tesis" ? "Buscar por rubro, texto o registro..." : "Buscar casos CIDH..."}
            className="pl-9"
            aria-label={tab === "tesis" ? "Buscar tesis" : "Buscar casos CIDH"}
          />
        </div>
        <Button type="submit">Buscar</Button>
      </form>

      {/* Filters */}
      {tab === "tesis" && (
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={tipo}
            onChange={(e) => updateParams({ tipo: e.target.value, page: "" })}
            aria-label="Filtrar por tipo"
            className="rounded-md border border-input bg-background px-3 py-1.5 text-sm"
          >
            <option value="todos">Todos los tipos</option>
            {TIPO_OPTIONS.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
          <select
            value={materia}
            onChange={(e) => updateParams({ materia: e.target.value, page: "" })}
            aria-label="Filtrar por materia"
            className="rounded-md border border-input bg-background px-3 py-1.5 text-sm"
          >
            <option value="">Todas las materias</option>
            {MATERIA_OPTIONS.map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>
          <select
            value={instancia}
            onChange={(e) => updateParams({ instancia: e.target.value, page: "" })}
            aria-label="Filtrar por instancia"
            className="rounded-md border border-input bg-background px-3 py-1.5 text-sm"
          >
            <option value="">Todas las instancias</option>
            {INSTANCIA_OPTIONS.map((i) => (
              <option key={i} value={i}>{i}</option>
            ))}
          </select>
          {activeFilterCount > 0 && (
            <button
              type="button"
              onClick={() => updateParams({ tipo: "", materia: "", instancia: "", q: "", page: "" })}
              className="text-xs text-primary underline"
            >
              Limpiar filtros ({activeFilterCount})
            </button>
          )}
        </div>
      )}

      {tab === "cidh" && uniqueCountries.length > 0 && (
        <div className="flex flex-wrap gap-2">
          <select
            value={country}
            onChange={(e) => updateParams({ country: e.target.value, page: "" })}
            aria-label="Filtrar por pais"
            className="rounded-md border border-input bg-background px-3 py-1.5 text-sm"
          >
            <option value="">Todos los paises</option>
            {uniqueCountries.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>
      )}

      {/* Summary */}
      <div role="status" aria-live="polite">
        {!state.loading && !state.errorMessage && (
          <p className="text-sm text-muted-foreground">
            {state.total.toLocaleString("es-MX")} resultado{state.total !== 1 ? "s" : ""}
            {q && ` para "${q}"`}
            {tipo && tipo !== "todos" && tab === "tesis" && ` · ${tipo}`}
            {materia && tab === "tesis" && ` · ${materia}`}
            {instancia && tab === "tesis" && ` · ${instancia}`}
          </p>
        )}
      </div>

      {/* Loading */}
      {state.loading && (
        <div role="status" aria-busy="true" className="space-y-3">
          <span className="sr-only">Cargando resultados...</span>
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-24 animate-pulse rounded-lg bg-muted" />
          ))}
        </div>
      )}

      {/* Error state */}
      {!state.loading && state.errorMessage && (
        <Card className="border-destructive/50">
          <CardContent className="py-10 text-center">
            <AlertCircle className="mx-auto mb-3 h-8 w-8 text-destructive" />
            <p className="font-medium text-destructive">{state.errorMessage}</p>
            <Button variant="outline" size="sm" className="mt-4" onClick={handleRetry}>
              <RotateCcw className="mr-2 h-3.5 w-3.5" />
              Reintentar
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Empty state */}
      {!state.loading && !state.errorMessage && state.total === 0 && (
        <Card>
          <CardContent className="py-16 text-center">
            <Scale className="mx-auto mb-4 h-10 w-10 text-muted-foreground/40" />
            <p className="font-medium">
              {q || activeFilterCount > 0 ? "Sin resultados" : "Sin datos de jurisprudencia"}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              {q || activeFilterCount > 0
                ? "Intenta con otros terminos o ajusta los filtros."
                : "Los datos de jurisprudencia se cargaran proximamente."}
            </p>
            {activeFilterCount > 0 && (
              <Button
                variant="link"
                size="sm"
                className="mt-2"
                onClick={() => updateParams({ tipo: "", materia: "", instancia: "", q: "", page: "", country: "" })}
              >
                Limpiar todos los filtros
              </Button>
            )}
          </CardContent>
        </Card>
      )}

      {/* Tesis results */}
      {!state.loading && !state.errorMessage && tab === "tesis" && state.tesis.length > 0 && (
        <div id="panel-tesis" role="tabpanel">
          <TesisResultList tesis={state.tesis} showGroupHeaders={tipo === "todos"} />
        </div>
      )}

      {/* CIDH results */}
      {!state.loading && !state.errorMessage && tab === "cidh" && state.cidh.length > 0 && (
        <div id="panel-cidh" role="tabpanel" className="space-y-3">
          {state.cidh.map((caso) => (
            <Card key={caso.id}>
              <CardHeader className="pb-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    <CardTitle className="text-base leading-snug">
                      <Link
                        href={`/app/jurisprudencia/cidh/${caso.id}`}
                        className="line-clamp-2 hover:underline"
                      >
                        {caso.caseName}
                      </Link>
                    </CardTitle>
                    <CardDescription className="text-xs">
                      {[
                        caso.caseNumber,
                        caso.country,
                        caso.decisionDate
                          ? new Date(caso.decisionDate).toLocaleDateString("es-MX", {
                              year: "numeric",
                              month: "long",
                              day: "numeric",
                            })
                          : null,
                      ]
                        .filter(Boolean)
                        .join(" — ")}
                    </CardDescription>
                  </div>
                  {caso.caseType && (
                    <Badge variant="outline" className="shrink-0">{caso.caseType}</Badge>
                  )}
                </div>
              </CardHeader>
              {caso.summary && (
                <CardContent className="pt-0">
                  <p className="line-clamp-2 text-sm text-muted-foreground">
                    {caso.summary}
                  </p>
                </CardContent>
              )}
            </Card>
          ))}
        </div>
      )}

      {/* Pagination */}
      {!state.errorMessage && state.pageCount > 1 && (
        <div className="flex items-center justify-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1}
            onClick={() => updateParams({ page: String(page - 1) })}
            aria-label="Pagina anterior"
          >
            Anterior
          </Button>
          <span className="text-sm text-muted-foreground">
            Pagina {page} de {state.pageCount}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= state.pageCount}
            onClick={() => updateParams({ page: String(page + 1) })}
            aria-label="Pagina siguiente"
          >
            Siguiente
          </Button>
        </div>
      )}
    </div>
  );
}

export default function JurisprudenciaPage() {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-lg bg-muted" />}>
      <JurisprudenciaContent />
    </Suspense>
  );
}
