"use client";

import { useState, useMemo } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ChevronDown, ChevronUp } from "lucide-react";
import { diffWords, type DiffToken } from "@/lib/text-diff";
import type { ArticleVersionEntry } from "@/hooks/use-article-history";

interface ArticleHistoryProps {
  versions: ArticleVersionEntry[];
  loading: boolean;
  totalVersions: number;
  currentContent: string;
}

function DiffView({
  oldContent,
  newContent,
}: {
  oldContent: string;
  newContent: string;
}) {
  const tokens = useMemo(
    () => diffWords(oldContent, newContent),
    [oldContent, newContent]
  );

  return (
    <div className="mt-3 rounded bg-muted/50 p-3">
      <div className="mb-2 flex gap-3 text-xs text-muted-foreground">
        <span className="flex items-center gap-1">
          <span className="inline-block h-2.5 w-2.5 rounded-sm bg-red-200 dark:bg-red-900/50" />
          Removido
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block h-2.5 w-2.5 rounded-sm bg-green-200 dark:bg-green-900/50" />
          Agregado
        </span>
      </div>
      <div className="whitespace-pre-wrap text-xs leading-relaxed">
        {tokens.map((token: DiffToken, i: number) => {
          if (token.type === "removed") {
            return (
              <del
                key={i}
                className="rounded-sm bg-red-200/70 text-red-900 no-underline line-through dark:bg-red-900/40 dark:text-red-300"
              >
                {token.text}
              </del>
            );
          }
          if (token.type === "added") {
            return (
              <ins
                key={i}
                className="rounded-sm bg-green-200/70 text-green-900 no-underline dark:bg-green-900/40 dark:text-green-300"
              >
                {token.text}
              </ins>
            );
          }
          return <span key={i}>{token.text}</span>;
        })}
      </div>
    </div>
  );
}

export function ArticleHistory({
  versions,
  loading,
  totalVersions,
  currentContent,
}: ArticleHistoryProps) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [viewModes, setViewModes] = useState<Record<string, "diff" | "full">>({});

  if (loading) {
    return (
      <div className="space-y-3">
        <h2 className="text-lg font-semibold">Historial de versiones</h2>
        <div className="space-y-2">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-12 animate-pulse rounded bg-muted" />
          ))}
        </div>
      </div>
    );
  }

  if (versions.length === 0) return null;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Historial de versiones</h2>
        <span className="text-sm text-muted-foreground">
          {totalVersions} version{totalVersions !== 1 ? "es" : ""}
        </span>
      </div>

      <div className="space-y-2">
        {versions.map((version, versionIndex) => {
          const isExpanded = expandedId === version.id;
          const isFirst = version.versionNumber === 1;

          // For diff, compare this version with the next one (or current content)
          const newerContent =
            versionIndex === 0
              ? currentContent
              : versions[versionIndex - 1].content;

          return (
            <div key={version.id} className="rounded-lg border p-3">
              <button
                type="button"
                className="flex w-full items-center justify-between gap-2 text-left"
                aria-expanded={isExpanded}
                onClick={() =>
                  setExpandedId(isExpanded ? null : version.id)
                }
              >
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={isFirst ? "default" : "secondary"}>
                    {isFirst
                      ? "Version original"
                      : `v${version.versionNumber}`}
                  </Badge>
                  {version.effectiveDate ? (
                    <>
                      <span className="text-xs font-medium text-foreground">
                        Reforma del{" "}
                        {new Date(version.effectiveDate).toLocaleDateString("es-MX", {
                          day: "numeric",
                          month: "long",
                          year: "numeric",
                        })}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        · Detectado el{" "}
                        {new Date(version.detectedAt).toLocaleDateString("es-MX", {
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                        })}
                      </span>
                    </>
                  ) : (
                    <span className="text-xs text-muted-foreground">
                      {new Date(version.detectedAt).toLocaleDateString("es-MX", {
                        year: "numeric",
                        month: "long",
                        day: "numeric",
                      })}
                    </span>
                  )}
                </div>
                {isExpanded ? (
                  <ChevronUp className="h-4 w-4 shrink-0 text-muted-foreground" />
                ) : (
                  <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
                )}
              </button>

              {version.decree && (
                <p className="mt-1 text-xs text-muted-foreground">
                  Decreto: {version.decree.decreeNumber || "S/N"}
                  {version.decree.description &&
                    ` — ${version.decree.description}`}
                </p>
              )}

              {version.changedFields &&
                Object.keys(version.changedFields).length > 0 && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Campos modificados:{" "}
                    {Object.keys(version.changedFields).join(", ")}
                  </p>
                )}

              {isExpanded && (() => {
                const versionViewMode = isFirst ? "full" : (viewModes[version.id] || "diff");
                const setVersionViewMode = (mode: "diff" | "full") =>
                  setViewModes((prev) => ({ ...prev, [version.id]: mode }));

                return (
                  <>
                    {!isFirst && (
                      <div className="mt-2 flex gap-1">
                        <Button
                          variant={versionViewMode === "diff" ? "default" : "outline"}
                          size="sm"
                          className="h-6 px-2 text-xs"
                          onClick={() => setVersionViewMode("diff")}
                        >
                          Diferencias
                        </Button>
                        <Button
                          variant={versionViewMode === "full" ? "default" : "outline"}
                          size="sm"
                          className="h-6 px-2 text-xs"
                          onClick={() => setVersionViewMode("full")}
                        >
                          Texto completo
                        </Button>
                      </div>
                    )}

                    {versionViewMode === "diff" ? (
                      <DiffView
                        oldContent={version.content}
                        newContent={newerContent}
                      />
                    ) : (
                      <div className="mt-3 rounded bg-muted/50 p-3">
                        <div className="whitespace-pre-wrap text-xs leading-relaxed">
                          {version.content}
                        </div>
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
          );
        })}
      </div>
    </div>
  );
}
