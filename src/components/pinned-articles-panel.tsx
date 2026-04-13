"use client";

import { useState, useCallback } from "react";
import Link from "next/link";
import { Pin, X, Trash2, Copy, Check, FolderDown, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useExpedienteContext } from "@/contexts/expediente-context";
import type { PinnedArticle } from "@/components/research-workspace";

interface PinnedArticlesPanelProps {
  pinnedArticles: PinnedArticle[];
  onUnpin: (articleId: string) => void;
  onClear: () => void;
}

export function PinnedArticlesPanel({
  pinnedArticles,
  onUnpin,
  onClear,
}: PinnedArticlesPanelProps) {
  const { activeCaseId } = useExpedienteContext();
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [bulkSaving, setBulkSaving] = useState(false);
  const [bulkSaved, setBulkSaved] = useState(false);

  const handleCopy = useCallback(async (art: PinnedArticle) => {
    const url = `${window.location.origin}/app/articulo/${art.id}`;
    const citation = `Art. ${art.articleNum} del ${art.codeName}. ${url}`;
    try {
      await navigator.clipboard.writeText(citation);
      setCopiedId(art.id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // Clipboard API not available
    }
  }, []);

  const handleBulkSave = useCallback(async () => {
    if (!activeCaseId || pinnedArticles.length === 0) return;
    setBulkSaving(true);
    try {
      await Promise.allSettled(
        pinnedArticles.map((art) =>
          fetch(`/api/expedientes/${activeCaseId}/articulos`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ articleId: art.id }),
          })
        )
      );
      setBulkSaved(true);
      setTimeout(() => setBulkSaved(false), 3000);
    } finally {
      setBulkSaving(false);
    }
  }, [activeCaseId, pinnedArticles]);
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b px-3 py-2">
        <h2 className="text-xs font-semibold text-muted-foreground">
          Articulos fijados
          {pinnedArticles.length > 0 && (
            <span className="ml-1.5 text-[10px] font-normal">
              ({pinnedArticles.length})
            </span>
          )}
        </h2>
        {pinnedArticles.length > 0 && (
          <Button
            variant="ghost"
            size="icon"
            className="h-5 w-5 text-muted-foreground"
            onClick={onClear}
            title="Limpiar todos"
          >
            <Trash2 className="h-3 w-3" />
          </Button>
        )}
      </div>

      {pinnedArticles.length === 0 ? (
        <div className="flex flex-1 items-center justify-center p-4">
          <div className="text-center">
            <Pin className="mx-auto h-5 w-5 text-muted-foreground/30" />
            <p className="mt-2 text-xs text-muted-foreground/60">
              Fija articulos desde los resultados para recopilarlos aqui
            </p>
          </div>
        </div>
      ) : (
        <>
          <ScrollArea className="flex-1">
            <div className="space-y-0.5 p-1.5">
              {pinnedArticles.map((art) => (
                <div
                  key={art.id}
                  className="group relative rounded-md border px-2.5 py-2 transition-colors hover:bg-muted/50"
                >
                  <Link
                    href={`/app/articulo/${art.id}`}
                    className="block"
                  >
                    <p className="text-xs font-medium">
                      Art. {art.articleNum}
                      <span className="ml-1 font-normal text-muted-foreground">
                        — {art.codeName}
                      </span>
                    </p>
                    <p className="mt-0.5 line-clamp-2 text-[10px] leading-relaxed text-muted-foreground">
                      {art.snippet}
                    </p>
                  </Link>
                  <div className="absolute right-1 top-1 flex gap-0.5 opacity-0 group-hover:opacity-100">
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-5 w-5"
                      onClick={() => handleCopy(art)}
                      title="Copiar citacion"
                    >
                      {copiedId === art.id ? (
                        <Check className="h-3 w-3 text-green-600" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-5 w-5"
                      onClick={() => onUnpin(art.id)}
                      title="Quitar de fijados"
                    >
                      <X className="h-3 w-3" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </ScrollArea>

          {/* Bulk save to expediente */}
          {activeCaseId && (
            <div className="border-t px-3 py-2">
              <Button
                variant="outline"
                size="sm"
                className="w-full gap-1.5 text-xs"
                onClick={handleBulkSave}
                disabled={bulkSaving || bulkSaved}
              >
                {bulkSaving ? (
                  <>
                    <Loader2 className="h-3 w-3 animate-spin" />
                    Guardando...
                  </>
                ) : bulkSaved ? (
                  <>
                    <Check className="h-3 w-3 text-green-600" />
                    Guardados al expediente
                  </>
                ) : (
                  <>
                    <FolderDown className="h-3 w-3" />
                    Guardar todos al expediente
                  </>
                )}
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
