"use client";

import { useCallback, useEffect, useMemo, useReducer, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Search,
  FileText,
  Scale,
  History,
  User,
  FolderOpen,
  Plus,
  Clock,
  BookOpen,
  Crosshair,
} from "lucide-react";
import { parseArticleReference } from "@/lib/article-reference-parser";
import { getJurisdictionShortLabel } from "@/lib/jurisdictions";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { useDebounce } from "@/hooks/use-debounce";
import { useRecentArticles } from "@/hooks/use-recent-articles";
import { useLegalCodes } from "@/hooks/use-legal-codes";
import { useExpedienteContext } from "@/contexts/expediente-context";

interface QuickArticle {
  id: string;
  articleNum: string;
  codeId: string;
  book: string;
  title: string;
  chapter: string;
}

interface LookupResult {
  id: string;
  articleNum: string;
  codeId: string;
  codeName: string;
  book: string;
  title: string;
  chapter: string;
  snippet: string;
}

type SearchState = {
  articles: QuickArticle[];
  lookupResults: LookupResult[];
  isReference: boolean;
  searching: boolean;
};

type SearchAction =
  | { type: "fetch_reference" }
  | { type: "fetch_ilike" }
  | { type: "lookup_success"; results: LookupResult[] }
  | { type: "ilike_success"; articles: QuickArticle[] }
  | { type: "error" }
  | { type: "reset" };

function searchReducer(_: SearchState, action: SearchAction): SearchState {
  switch (action.type) {
    case "fetch_reference":
      return { articles: [], lookupResults: [], isReference: true, searching: true };
    case "fetch_ilike":
      return { articles: [], lookupResults: [], isReference: false, searching: true };
    case "lookup_success":
      return { articles: [], lookupResults: action.results, isReference: true, searching: false };
    case "ilike_success":
      return { articles: action.articles, lookupResults: [], isReference: false, searching: false };
    case "error":
      return { articles: [], lookupResults: [], isReference: false, searching: false };
    case "reset":
      return { articles: [], lookupResults: [], isReference: false, searching: false };
  }
}

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const debouncedQuery = useDebounce(query, 250);
  const [search, dispatch] = useReducer(searchReducer, {
    articles: [],
    lookupResults: [],
    isReference: false,
    searching: false,
  });
  const router = useRouter();
  const { recentArticles } = useRecentArticles();
  const { codes } = useLegalCodes();
  const { cases, activeCase } = useExpedienteContext();

  // Global Cmd+K shortcut
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, []);

  // Listen for custom event from header button
  useEffect(() => {
    function handleOpen() {
      setOpen(true);
    }
    document.addEventListener("open-command-palette", handleOpen);
    return () =>
      document.removeEventListener("open-command-palette", handleOpen);
  }, []);

  // Detect if query is a structured article reference
  const parsedRef = useMemo(
    () =>
      debouncedQuery.length >= 1
        ? parseArticleReference(debouncedQuery, codes)
        : null,
    [debouncedQuery, codes]
  );

  // Search articles when query changes — uses lookup for references, ILIKE for concepts
  useEffect(() => {
    if (debouncedQuery.length < 1) {
      dispatch({ type: "reset" });
      return;
    }

    let cancelled = false;

    if (parsedRef) {
      dispatch({ type: "fetch_reference" });
      const params = new URLSearchParams({ num: parsedRef.articleNum });
      if (parsedRef.codeId) params.set("codeId", parsedRef.codeId);

      fetch(`/api/articulos/lookup?${params}`)
        .then((res) => res.json())
        .then((data) => {
          if (cancelled) return;
          const results: LookupResult[] = [];
          if (data.exact) results.push(data.exact);
          if (Array.isArray(data.alternatives)) results.push(...data.alternatives);
          dispatch({ type: "lookup_success", results });
        })
        .catch(() => {
          if (!cancelled) dispatch({ type: "error" });
        });
    } else {
      if (debouncedQuery.length < 2) {
        dispatch({ type: "reset" });
        return;
      }

      dispatch({ type: "fetch_ilike" });

      fetch(
        `/api/articulos/buscar-rapido?q=${encodeURIComponent(debouncedQuery)}`
      )
        .then((res) => res.json())
        .then((data) => {
          if (!cancelled && Array.isArray(data)) {
            dispatch({ type: "ilike_success", articles: data });
          }
        })
        .catch(() => {
          if (!cancelled) dispatch({ type: "error" });
        });
    }

    return () => {
      cancelled = true;
    };
  }, [debouncedQuery, parsedRef]);

  const navigate = useCallback(
    (path: string) => {
      setOpen(false);
      setQuery("");
      router.push(path);
    },
    [router]
  );

  const handleOpenChange = useCallback((nextOpen: boolean) => {
    setOpen(nextOpen);
    if (!nextOpen) setQuery("");
  }, []);

  const lowerQuery = query.toLowerCase();

  const filteredCodes = useMemo(
    () =>
      query
        ? codes.filter(
            (c) =>
              c.name.toLowerCase().includes(lowerQuery) ||
              c.id.toLowerCase().includes(lowerQuery)
          )
        : [],
    [codes, query, lowerQuery]
  );

  const filteredCases = useMemo(
    () =>
      query
        ? cases.filter((c) =>
            c.name.toLowerCase().includes(lowerQuery)
          )
        : [],
    [cases, query, lowerQuery]
  );

  const codeNameMap = useMemo(
    () => new Map(codes.map((c) => [c.id, c.name])),
    [codes]
  );

  return (
    <CommandDialog
      open={open}
      onOpenChange={handleOpenChange}
      title="Paleta de comandos"
      description="Busca artículos, páginas, expedientes y más"
    >
      <CommandInput
        placeholder="Buscar artículos, páginas, expedientes..."
        value={query}
        onValueChange={setQuery}
      />
      {parsedRef && (
        <div className="flex items-center gap-2 border-b px-3 py-1.5 bg-primary/5">
          <Crosshair className="size-3.5 text-primary shrink-0" />
          <span className="text-xs text-primary font-medium">
            Art. {parsedRef.articleNum}
          </span>
          {parsedRef.codeHint && (
            <span className="text-xs text-muted-foreground">
              — {parsedRef.codeId
                ? codes.find((c) => c.id === parsedRef.codeId)?.name ?? parsedRef.codeHint
                : parsedRef.codeHint}
            </span>
          )}
          <span className="ml-auto text-[10px] text-muted-foreground/60">
            Búsqueda exacta
          </span>
        </div>
      )}
      <CommandList aria-live="polite">
        <CommandEmpty>
          {search.searching ? "Buscando..." : "No se encontraron resultados."}
        </CommandEmpty>

        {/* Quick actions — show when no query */}
        {!query && (
          <CommandGroup heading="Acciones rápidas">
            <CommandItem onSelect={() => navigate("/app/expedientes")}>
              <Plus className="text-primary" />
              <span>Crear expediente</span>
            </CommandItem>
            <CommandItem onSelect={() => navigate("/app/cambios")}>
              <History className="text-primary" />
              <span>Cambios detectados</span>
            </CommandItem>
          </CommandGroup>
        )}

        {/* Pages — show when no query */}
        {!query && (
          <>
            <CommandSeparator />
            <CommandGroup heading="Páginas">
              <CommandItem onSelect={() => navigate("/app")}>
                <Scale />
                <span>Dashboard</span>
              </CommandItem>
              <CommandItem onSelect={() => navigate("/app/buscar")}>
                <Search />
                <span>Buscar en legislacion</span>
              </CommandItem>
              <CommandItem onSelect={() => navigate("/app/jurisprudencia")}>
                <Scale />
                <span>Jurisprudencia</span>
              </CommandItem>
              <CommandItem onSelect={() => navigate("/app/expedientes")}>
                <FolderOpen />
                <span>Expedientes</span>
              </CommandItem>
              <CommandItem onSelect={() => navigate("/app/cambios")}>
                <History />
                <span>Cambios detectados</span>
              </CommandItem>
              <CommandItem onSelect={() => navigate("/app/cuenta")}>
                <User />
                <span>Mi cuenta</span>
              </CommandItem>
            </CommandGroup>
          </>
        )}

        {/* Recent articles */}
        {!query && recentArticles.length > 0 && (
          <>
            <CommandSeparator />
            <CommandGroup heading="Artículos recientes">
              {recentArticles.slice(0, 5).map((art) => (
                <CommandItem
                  key={art.id}
                  value={`reciente-${art.articleNum}-${art.codeName}`}
                  onSelect={() => navigate(`/app/articulo/${art.id}`)}
                >
                  <Clock className="text-muted-foreground" />
                  <div className="flex flex-col">
                    <span>
                      Art. {art.articleNum}{" "}
                      <span className="text-muted-foreground">
                        — {art.codeName}
                      </span>
                    </span>
                    {art.chapter && (
                      <span className="text-xs text-muted-foreground truncate max-w-[300px]">
                        {art.chapter}
                      </span>
                    )}
                  </div>
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        )}

        {/* Active case */}
        {!query && activeCase && (
          <>
            <CommandSeparator />
            <CommandGroup heading="Expediente activo">
              <CommandItem
                onSelect={() =>
                  navigate(`/app/expedientes/${activeCase.id}`)
                }
              >
                <FolderOpen className="text-primary" />
                <div className="flex flex-col">
                  <span>{activeCase.name}</span>
                  <span className="text-xs text-muted-foreground">
                    {activeCase.articleCount} artículos ·{" "}
                    {activeCase.noteCount} notas
                  </span>
                </div>
              </CommandItem>
            </CommandGroup>
          </>
        )}

        {/* Search results: codes */}
        {filteredCodes.length > 0 && (
          <>
            <CommandSeparator />
            <CommandGroup heading="Códigos">
              {filteredCodes.slice(0, 5).map((code) => (
                <CommandItem
                  key={code.id}
                  value={`codigo-${code.id}-${code.name}`}
                  onSelect={() =>
                    navigate(`/app/buscar?codeId=${code.id}`)
                  }
                >
                  <BookOpen className="text-muted-foreground" />
                  <div className="flex flex-col">
                    <span>{code.name}</span>
                    <span className="text-xs text-muted-foreground">
                      {code.articleCount} artículos · {getJurisdictionShortLabel(code.jurisdiction)}
                    </span>
                  </div>
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        )}

        {/* Search results: expedientes */}
        {filteredCases.length > 0 && (
          <>
            <CommandSeparator />
            <CommandGroup heading="Expedientes">
              {filteredCases.slice(0, 5).map((c) => (
                <CommandItem
                  key={c.id}
                  value={`expediente-${c.id}-${c.name}`}
                  onSelect={() =>
                    navigate(`/app/expedientes/${c.id}`)
                  }
                >
                  <FolderOpen className="text-muted-foreground" />
                  <span>{c.name}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        )}

        {/* Exact lookup results (structured reference detected) */}
        {search.lookupResults.length > 0 && (
          <>
            <CommandSeparator />
            <CommandGroup heading={search.isReference ? "Resultado exacto" : "Artículos"}>
              {search.lookupResults.map((art) => (
                <CommandItem
                  key={art.id}
                  value={`lookup-${art.id}-${art.articleNum}-${art.codeId}`}
                  onSelect={() =>
                    navigate(`/app/articulo/${art.id}`)
                  }
                >
                  <Crosshair className="text-primary" />
                  <div className="flex flex-col">
                    <span>
                      Art. {art.articleNum}{" "}
                      <span className="text-muted-foreground">
                        — {art.codeName}
                      </span>
                    </span>
                    <span className="text-xs text-muted-foreground truncate max-w-[300px]">
                      {art.chapter || art.snippet}
                    </span>
                  </div>
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        )}

        {/* Search results: articles (ILIKE fallback) */}
        {search.articles.length > 0 && (
          <>
            <CommandSeparator />
            <CommandGroup heading="Artículos">
              {search.articles.map((art) => (
                <CommandItem
                  key={art.id}
                  value={`articulo-${art.id}-${art.articleNum}-${art.codeId}`}
                  onSelect={() =>
                    navigate(`/app/articulo/${art.id}`)
                  }
                >
                  <FileText className="text-muted-foreground" />
                  <div className="flex flex-col">
                    <span>
                      Art. {art.articleNum}{" "}
                      <span className="text-muted-foreground">
                        — {codeNameMap.get(art.codeId) || art.codeId}
                      </span>
                    </span>
                    <span className="text-xs text-muted-foreground truncate max-w-[300px]">
                      {art.chapter}
                    </span>
                  </div>
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        )}

        {/* Full search shortcut */}
        {query.length >= 2 && (
          <>
            <CommandSeparator />
            <CommandGroup heading="Búsqueda avanzada">
              <CommandItem
                onSelect={() =>
                  navigate(
                    `/app/buscar?q=${encodeURIComponent(query)}`
                  )
                }
              >
                <Search className="text-primary" />
                <div className="flex flex-col">
                  <span>
                    Buscar en legislacion:{" "}
                    <span className="font-medium">&quot;{query}&quot;</span>
                  </span>
                  <span className="text-xs text-muted-foreground">
                    Busqueda avanzada en toda la legislacion
                  </span>
                </div>
              </CommandItem>
            </CommandGroup>
          </>
        )}
      </CommandList>
    </CommandDialog>
  );
}
