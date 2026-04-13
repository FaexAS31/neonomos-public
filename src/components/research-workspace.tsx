"use client";

import { useReducer, useCallback, useRef, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Search, Crosshair, History, Pin, BookOpen, Sparkles, Command, Check, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { SearchHistoryPanel } from "@/components/search-history-panel";
import { PinnedArticlesPanel } from "@/components/pinned-articles-panel";
import { GroupedResults } from "@/components/grouped-results";
import { useTrackEvent } from "@/hooks/use-track-event";
import { useLegalCodes } from "@/hooks/use-legal-codes";
import { useExpedienteContext } from "@/contexts/expediente-context";
import { parseArticleReference } from "@/lib/article-reference-parser";
import {
  type JurisdictionTier,
  JURISDICTION_TIER_ORDER,
  JURISDICTION_TIER_LABELS,
  getJurisdictionTier,
} from "@/lib/jurisdictions";
import type { SearchResult } from "@/types";

// --- State types ---

export interface SearchHistoryEntry {
  id: string;
  query: string;
  parentId: string | null;
  results: SearchResult[];
  resultCount: number;
  timestamp: number;
}

export interface PinnedArticle {
  id: string;
  articleNum: string;
  codeName: string;
  codeId: string;
  snippet: string;
  pinnedAt: number;
}

interface WorkspaceState {
  searchHistory: SearchHistoryEntry[];
  pinnedArticles: PinnedArticle[];
  activeQueryId: string | null;
  currentResults: SearchResult[];
  loading: boolean;
  error: string | null;
}

type WorkspaceAction =
  | { type: "fetch"; id: string; query: string; parentId: string | null }
  | { type: "success"; id: string; results: SearchResult[] }
  | { type: "error"; message: string }
  | { type: "restore"; id: string }
  | { type: "pin"; article: PinnedArticle }
  | { type: "unpin"; articleId: string }
  | { type: "clear_pins" };

const MAX_HISTORY = 20;
const MAX_PINS = 25;

// --- localStorage persistence ---
const PINS_STORAGE_KEY = "neonomos_workspace_pins";
const HISTORY_STORAGE_KEY = "neonomos_workspace_history";

function readPins(): PinnedArticle[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(PINS_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as PinnedArticle[]) : [];
  } catch {
    return [];
  }
}

function readHistory(): SearchHistoryEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as SearchHistoryEntry[]) : [];
  } catch {
    return [];
  }
}

function writePins(pins: PinnedArticle[]) {
  localStorage.setItem(PINS_STORAGE_KEY, JSON.stringify(pins));
}

function writeHistory(history: SearchHistoryEntry[]) {
  localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(history));
}

// Lookup API response shape
interface LookupItem {
  id: string;
  articleNum: string;
  codeId: string;
  codeName: string;
  jurisdiction: string;
  book: string;
  title: string;
  chapter: string;
  snippet: string;
}

function lookupToSearchResult(item: LookupItem): SearchResult {
  return {
    id: item.id,
    articleNum: item.articleNum,
    title: item.title,
    chapter: item.chapter,
    book: item.book,
    content: item.snippet,
    hierarchyPath: [item.book, item.title, item.chapter].filter(Boolean).join(" > "),
    relevance: 1.0,
    codeId: item.codeId,
    codeName: item.codeName,
    jurisdiction: item.jurisdiction,
  };
}

function workspaceReducer(
  state: WorkspaceState,
  action: WorkspaceAction
): WorkspaceState {
  switch (action.type) {
    case "fetch": {
      const entry: SearchHistoryEntry = {
        id: action.id,
        query: action.query,
        parentId: action.parentId,
        results: [],
        resultCount: 0,
        timestamp: Date.now(),
      };
      return {
        ...state,
        searchHistory: [entry, ...state.searchHistory].slice(0, MAX_HISTORY),
        activeQueryId: action.id,
        currentResults: [],
        loading: true,
        error: null,
      };
    }
    case "success": {
      const history = state.searchHistory.map((h) =>
        h.id === action.id
          ? { ...h, results: action.results, resultCount: action.results.length }
          : h
      );
      return {
        ...state,
        searchHistory: history,
        currentResults: action.results,
        loading: false,
        error: null,
      };
    }
    case "error":
      return { ...state, loading: false, error: action.message };
    case "restore": {
      const entry = state.searchHistory.find((h) => h.id === action.id);
      if (!entry) return state;
      return {
        ...state,
        activeQueryId: action.id,
        currentResults: entry.results,
        loading: false,
        error: null,
      };
    }
    case "pin": {
      if (state.pinnedArticles.some((p) => p.id === action.article.id)) return state;
      return {
        ...state,
        pinnedArticles: [...state.pinnedArticles, action.article].slice(0, MAX_PINS),
      };
    }
    case "unpin":
      return {
        ...state,
        pinnedArticles: state.pinnedArticles.filter((p) => p.id !== action.articleId),
      };
    case "clear_pins":
      return { ...state, pinnedArticles: [] };
  }
}

interface ResearchWorkspaceProps {
  initialQuery?: string;
  initialCodeId?: string;
}

export function ResearchWorkspace({
  initialQuery,
  initialCodeId,
}: ResearchWorkspaceProps) {
  const [state, dispatch] = useReducer(workspaceReducer, undefined, () => ({
    searchHistory: readHistory(),
    pinnedArticles: readPins(),
    activeQueryId: null,
    currentResults: [],
    loading: false,
    error: null,
  }));
  const router = useRouter();
  const trackEvent = useTrackEvent();
  const inputRef = useRef<HTMLInputElement>(null);
  const initialFetched = useRef(false);
  const { codes } = useLegalCodes();

  // Persist pins and search history to localStorage
  useEffect(() => {
    writePins(state.pinnedArticles);
  }, [state.pinnedArticles]);

  useEffect(() => {
    writeHistory(state.searchHistory);
  }, [state.searchHistory]);

  // Cmd+/ → focus search input
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "/") {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, []);

  const doSearch = useCallback(
    (query: string, parentId: string | null = null, codeId?: string) => {
      if (!query.trim()) return;
      const id = crypto.randomUUID();
      dispatch({ type: "fetch", id, query: query.trim(), parentId });

      const parsed = parseArticleReference(query.trim(), codes);

      if (parsed) {
        // Exact article lookup
        // Exact article lookup path
        const params = new URLSearchParams({ num: parsed.articleNum });
        if (parsed.codeId) params.set("codeId", parsed.codeId);

        fetch(`/api/articulos/lookup?${params}`)
          .then((res) => {
            if (!res.ok) throw new Error("Error en la busqueda");
            return res.json();
          })
          .then((data: { exact: LookupItem | null; alternatives: LookupItem[] }) => {
            const results: SearchResult[] = [];
            if (data.exact) results.push(lookupToSearchResult(data.exact));
            if (data.alternatives) {
              results.push(...data.alternatives.map(lookupToSearchResult));
            }
            dispatch({ type: "success", id, results });
            trackEvent("lookup", { query, resultCount: results.length });
          })
          .catch((err) => {
            dispatch({ type: "error", message: err.message });
          });
      } else {
        // Semantic search
        // Semantic search path
        const params = new URLSearchParams({ q: query.trim() });
        if (codeId) params.set("codeId", codeId);
        fetch(`/api/buscar?${params}`)
          .then((res) => {
            if (!res.ok) throw new Error("Error en la busqueda");
            return res.json();
          })
          .then((data: SearchResult[]) => {
            dispatch({ type: "success", id, results: data });
            trackEvent("search", { query, resultCount: data.length });
          })
          .catch((err) => {
            dispatch({ type: "error", message: err.message });
          });
      }
    },
    [trackEvent, codes]
  );

  // Run initial query from URL params once
  useEffect(() => {
    if (initialQuery && !initialFetched.current) {
      initialFetched.current = true;
      doSearch(initialQuery, null, initialCodeId);
    }
  }, [initialQuery, initialCodeId, doSearch]);

  const handleSubmit = useCallback(
    (e: React.FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const query = inputRef.current?.value.trim();
      if (!query) return;
      doSearch(query);
      // Update URL without full navigation
      router.replace(`/app/buscar?q=${encodeURIComponent(query)}`, {
        scroll: false,
      });
    },
    [doSearch, router]
  );

  const handleSubsearch = useCallback(
    (parentId: string, parentQuery: string, extra: string) => {
      const combined = `${parentQuery} ${extra}`.trim();
      doSearch(combined, parentId);
      router.replace(`/app/buscar?q=${encodeURIComponent(combined)}`, {
        scroll: false,
      });
    },
    [doSearch, router]
  );

  const handleRestore = useCallback((id: string) => {
    dispatch({ type: "restore", id });
  }, []);

  const handlePin = useCallback(
    (result: SearchResult) => {
      dispatch({
        type: "pin",
        article: {
          id: result.id,
          articleNum: result.articleNum,
          codeName: result.codeName,
          codeId: result.codeId,
          snippet: result.content.slice(0, 120),
          pinnedAt: Date.now(),
        },
      });
    },
    []
  );

  const handleUnpin = useCallback((articleId: string) => {
    dispatch({ type: "unpin", articleId });
  }, []);

  const { createCase } = useExpedienteContext();
  const [mobilePanel, setMobilePanel] = useState<"history" | "pins" | null>(null);

  const handleQuickCase = useCallback(async () => {
    const now = new Date();
    const name = `Investigación ${now.toLocaleDateString("es-MX", { day: "2-digit", month: "short", year: "numeric" })}`;
    await createCase(name);
    inputRef.current?.focus();
  }, [createCase]);

  const pinnedIds = new Set(state.pinnedArticles.map((p) => p.id));
  const [inputValue, setInputValue] = useState(initialQuery ?? "");
  const [jurisdictionFilter, setJurisdictionFilter] = useState<JurisdictionTier | null>(null);

  const filteredResults = useMemo(() => {
    if (!jurisdictionFilter) return state.currentResults;
    return state.currentResults.filter(
      (r) => getJurisdictionTier(r.jurisdiction) === jurisdictionFilter
    );
  }, [state.currentResults, jurisdictionFilter]);

  // Check which tiers have results for showing/hiding chips
  const availableTiers = useMemo(() => {
    const tiers = new Set<JurisdictionTier>();
    for (const r of state.currentResults) {
      tiers.add(getJurisdictionTier(r.jurisdiction));
    }
    return tiers;
  }, [state.currentResults]);
  const liveRef = useMemo(
    () => (inputValue.length >= 1 ? parseArticleReference(inputValue, codes) : null),
    [inputValue, codes]
  );

  return (
    <div className="flex h-full gap-0">
      {/* Left panel — search history (desktop only) */}
      <div className="hidden w-60 shrink-0 border-r lg:block">
        <SearchHistoryPanel
          history={state.searchHistory}
          activeQueryId={state.activeQueryId}
          onRestore={handleRestore}
          onSubsearch={handleSubsearch}
        />
      </div>

      {/* Center — search input + grouped results */}
      <div className="min-w-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-3xl space-y-6 p-4 sm:p-6">
          {/* Search input + mobile triggers */}
          <div className="space-y-2">
            <form onSubmit={handleSubmit} className="flex gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  ref={inputRef}
                  defaultValue={initialQuery}
                  placeholder="Buscar en la legislacion (ej: homicidio, art. 123 CPF)..."
                  className="pl-9"
                  autoFocus
                  onChange={(e) => setInputValue(e.target.value)}
                />
              </div>
              <Button type="submit" disabled={state.loading}>
                {state.loading ? "Buscando..." : "Buscar"}
              </Button>
            </form>

            {/* Mobile panel triggers — visible on small screens only */}
            <div className="flex gap-2 lg:hidden">
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5 text-xs"
                onClick={() => setMobilePanel("history")}
              >
                <History className="h-3.5 w-3.5" />
                Historial
                {state.searchHistory.length > 0 && (
                  <span className="rounded-full bg-muted px-1.5 text-[10px]">
                    {state.searchHistory.length}
                  </span>
                )}
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5 text-xs"
                onClick={() => setMobilePanel("pins")}
              >
                <Pin className="h-3.5 w-3.5" />
                Fijados
                {state.pinnedArticles.length > 0 && (
                  <span className="rounded-full bg-primary/10 text-primary px-1.5 text-[10px]">
                    {state.pinnedArticles.length}
                  </span>
                )}
              </Button>
            </div>
          </div>

          {/* Jurisdiction filter chips — visible when there are results */}
          {state.currentResults.length > 0 && (
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filtrar por jurisdiccion">
              <button
                onClick={() => setJurisdictionFilter(null)}
                aria-pressed={jurisdictionFilter === null}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                  jurisdictionFilter === null
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border bg-background text-muted-foreground hover:border-primary/50 hover:text-foreground"
                }`}
              >
                {jurisdictionFilter === null && <Check className="h-3 w-3" aria-hidden="true" />}
                Todos
                <span className="text-[10px] opacity-70">{state.currentResults.length}</span>
              </button>
              {JURISDICTION_TIER_ORDER.map((tier) => {
                if (!availableTiers.has(tier)) return null;
                const count = state.currentResults.filter(
                  (r) => getJurisdictionTier(r.jurisdiction) === tier
                ).length;
                const isSelected = jurisdictionFilter === tier;
                return (
                  <button
                    key={tier}
                    onClick={() => setJurisdictionFilter(isSelected ? null : tier)}
                    aria-pressed={isSelected}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                      isSelected
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border bg-background text-muted-foreground hover:border-primary/50 hover:text-foreground"
                    }`}
                  >
                    {isSelected && <Check className="h-3 w-3" aria-hidden="true" />}
                    {JURISDICTION_TIER_LABELS[tier]}
                    <span className="text-[10px] opacity-70">{count}</span>
                  </button>
                );
              })}
              {jurisdictionFilter && (
                <button
                  onClick={() => setJurisdictionFilter(null)}
                  className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
                >
                  <X className="h-3 w-3" />
                  Limpiar
                </button>
              )}
            </div>
          )}

          {/* Filter count indicator */}
          {jurisdictionFilter && filteredResults.length !== state.currentResults.length && (
            <p className="text-xs text-muted-foreground">
              {filteredResults.length} de {state.currentResults.length} resultados
            </p>
          )}

          {/* Reference detection indicator */}
          {liveRef && (
            <div className="flex items-center gap-2 rounded-md border border-primary/20 bg-primary/5 px-3 py-1.5">
              <Crosshair className="size-3.5 text-primary shrink-0" />
              <span className="text-xs text-primary font-medium">
                Art. {liveRef.articleNum}
              </span>
              {liveRef.codeHint && (
                <span className="text-xs text-muted-foreground">
                  — {liveRef.codeId
                    ? codes.find((c) => c.id === liveRef.codeId)?.name ?? liveRef.codeHint
                    : liveRef.codeHint}
                </span>
              )}
              <span className="ml-auto text-[10px] text-muted-foreground/60">
                Busqueda exacta
              </span>
            </div>
          )}

          {/* Error */}
          {state.error && (
            <p className="text-sm text-destructive">{state.error}</p>
          )}

          {/* Empty state — improved with direct actions */}
          {!state.loading &&
            state.currentResults.length === 0 &&
            state.searchHistory.length === 0 && (
              <div className="py-10 text-center space-y-6">
                <div>
                  <Search className="mx-auto h-10 w-10 text-muted-foreground/30" />
                  <p className="mt-3 text-sm text-muted-foreground">
                    Busca articulos, leyes o conceptos juridicos
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground/60">
                    Ej: &quot;homicidio calificado&quot;, &quot;legitima defensa&quot;,
                    &quot;art. 123 CPF&quot;
                  </p>
                </div>

                <div className="mx-auto grid max-w-md grid-cols-1 gap-2 sm:grid-cols-2">
                  <Link
                    href="/app/leyes"
                    className="flex items-center gap-2.5 rounded-lg border px-4 py-3 text-left text-sm transition-colors hover:bg-muted/50"
                  >
                    <BookOpen className="h-4 w-4 shrink-0 text-muted-foreground" />
                    <div>
                      <p className="font-medium">Explorar leyes</p>
                      <p className="text-[11px] text-muted-foreground">481 leyes federales y de BC</p>
                    </div>
                  </Link>
                  <Link
                    href="/app/temas"
                    className="flex items-center gap-2.5 rounded-lg border px-4 py-3 text-left text-sm transition-colors hover:bg-muted/50"
                  >
                    <Sparkles className="h-4 w-4 shrink-0 text-muted-foreground" />
                    <div>
                      <p className="font-medium">Temas juridicos</p>
                      <p className="text-[11px] text-muted-foreground">Navega por area de practica</p>
                    </div>
                  </Link>
                  <button
                    onClick={handleQuickCase}
                    className="flex items-center gap-2.5 rounded-lg border px-4 py-3 text-left text-sm transition-colors hover:bg-muted/50"
                  >
                    <Pin className="h-4 w-4 shrink-0 text-muted-foreground" />
                    <div>
                      <p className="font-medium">Investigacion rapida</p>
                      <p className="text-[11px] text-muted-foreground">Crea un expediente y comienza</p>
                    </div>
                  </button>
                  <div className="flex items-center gap-2.5 rounded-lg border border-dashed px-4 py-3 text-left text-sm text-muted-foreground">
                    <Command className="h-4 w-4 shrink-0" />
                    <div>
                      <p className="font-medium">Busqueda rapida</p>
                      <p className="text-[11px] text-muted-foreground/60">
                        <kbd className="rounded border bg-muted px-1 font-mono text-[10px]">Cmd</kbd>
                        {" + "}
                        <kbd className="rounded border bg-muted px-1 font-mono text-[10px]">K</kbd>
                        {" desde cualquier pagina"}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            )}

          {/* No results */}
          {!state.loading &&
            state.currentResults.length === 0 &&
            state.searchHistory.length > 0 &&
            state.activeQueryId && (
              <p className="text-sm text-muted-foreground">
                No se encontraron resultados para esta busqueda.
              </p>
            )}

          {/* Loading */}
          {state.loading && (
            <div className="space-y-4">
              {Array.from({ length: 3 }).map((_, i) => (
                <div
                  key={i}
                  className="h-24 animate-pulse rounded-lg border bg-muted"
                />
              ))}
            </div>
          )}

          {/* Results */}
          {!state.loading && filteredResults.length > 0 && (
            <GroupedResults
              results={filteredResults}
              pinnedIds={pinnedIds}
              onPin={handlePin}
              onUnpin={handleUnpin}
            />
          )}
        </div>
      </div>

      {/* Right panel — pinned articles (desktop only) */}
      <div className="hidden w-70 shrink-0 border-l xl:block">
        <PinnedArticlesPanel
          pinnedArticles={state.pinnedArticles}
          onUnpin={handleUnpin}
          onClear={() => dispatch({ type: "clear_pins" })}
        />
      </div>

      {/* Mobile Sheet — history or pins */}
      <Sheet open={mobilePanel !== null} onOpenChange={(open) => !open && setMobilePanel(null)}>
        <SheetContent side="bottom" className="h-[70vh] p-0" showCloseButton={false}>
          <SheetHeader className="border-b px-4 py-3">
            <div className="flex items-center gap-2">
              <button
                className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                  mobilePanel === "history"
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground"
                }`}
                onClick={() => setMobilePanel("history")}
              >
                Historial ({state.searchHistory.length})
              </button>
              <button
                className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                  mobilePanel === "pins"
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground"
                }`}
                onClick={() => setMobilePanel("pins")}
              >
                Fijados ({state.pinnedArticles.length})
              </button>
            </div>
            <SheetTitle className="sr-only">
              {mobilePanel === "history" ? "Historial de busqueda" : "Articulos fijados"}
            </SheetTitle>
            <SheetDescription className="sr-only">
              {mobilePanel === "history"
                ? "Tu historial de busquedas recientes"
                : "Articulos que has fijado durante tu investigacion"}
            </SheetDescription>
          </SheetHeader>
          <div className="flex-1 overflow-y-auto">
            {mobilePanel === "history" ? (
              <SearchHistoryPanel
                history={state.searchHistory}
                activeQueryId={state.activeQueryId}
                onRestore={(id) => {
                  handleRestore(id);
                  setMobilePanel(null);
                }}
                onSubsearch={(parentId, parentQuery, extra) => {
                  handleSubsearch(parentId, parentQuery, extra);
                  setMobilePanel(null);
                }}
              />
            ) : (
              <PinnedArticlesPanel
                pinnedArticles={state.pinnedArticles}
                onUnpin={handleUnpin}
                onClear={() => dispatch({ type: "clear_pins" })}
              />
            )}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
