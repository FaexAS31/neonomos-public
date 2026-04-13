"use client";

import { useState, useCallback } from "react";
import { Plus, Search, CornerDownRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import type { SearchHistoryEntry } from "@/components/research-workspace";

interface SearchHistoryPanelProps {
  history: SearchHistoryEntry[];
  activeQueryId: string | null;
  onRestore: (id: string) => void;
  onSubsearch: (parentId: string, parentQuery: string, extra: string) => void;
}

function formatTimeAgo(timestamp: number): string {
  const seconds = Math.floor((Date.now() - timestamp) / 1000);
  if (seconds < 60) return "ahora";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h`;
}

export function SearchHistoryPanel({
  history,
  activeQueryId,
  onRestore,
  onSubsearch,
}: SearchHistoryPanelProps) {
  const [subsearchId, setSubsearchId] = useState<string | null>(null);
  const [subsearchValue, setSubsearchValue] = useState("");

  const handleSubsearchSubmit = useCallback(
    (parentId: string, parentQuery: string) => {
      if (!subsearchValue.trim()) return;
      onSubsearch(parentId, parentQuery, subsearchValue.trim());
      setSubsearchId(null);
      setSubsearchValue("");
    },
    [subsearchValue, onSubsearch]
  );

  if (history.length === 0) {
    return (
      <div className="flex h-full flex-col">
        <div className="border-b px-3 py-2">
          <h2 className="text-xs font-semibold text-muted-foreground">
            Historial de investigacion
          </h2>
        </div>
        <div className="flex flex-1 items-center justify-center p-4">
          <p className="text-center text-xs text-muted-foreground/60">
            Tus busquedas apareceran aqui
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      <div className="border-b px-3 py-2">
        <h2 className="text-xs font-semibold text-muted-foreground">
          Historial de investigacion
        </h2>
      </div>
      <ScrollArea className="flex-1">
        <div className="space-y-0.5 p-1.5">
          {history.map((entry) => (
            <div key={entry.id}>
              <div
                className={`group flex items-start gap-1.5 rounded-md px-2 py-1.5 text-sm transition-colors cursor-pointer ${
                  entry.id === activeQueryId
                    ? "bg-accent text-accent-foreground"
                    : "hover:bg-muted/50"
                }`}
                onClick={() => onRestore(entry.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter") onRestore(entry.id);
                }}
              >
                {entry.parentId ? (
                  <CornerDownRight className="mt-0.5 h-3 w-3 shrink-0 text-muted-foreground" />
                ) : (
                  <Search className="mt-0.5 h-3 w-3 shrink-0 text-muted-foreground" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium">{entry.query}</p>
                  <p className="text-[10px] text-muted-foreground">
                    {entry.resultCount} resultado
                    {entry.resultCount !== 1 ? "s" : ""} ·{" "}
                    {formatTimeAgo(entry.timestamp)}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-5 w-5 shrink-0 opacity-0 group-hover:opacity-100"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSubsearchId(
                      subsearchId === entry.id ? null : entry.id
                    );
                    setSubsearchValue("");
                  }}
                  title="Refinar busqueda"
                >
                  <Plus className="h-3 w-3" />
                </Button>
              </div>

              {/* Inline subsearch input */}
              {subsearchId === entry.id && (
                <div className="ml-5 mr-1 mt-1 mb-1 flex gap-1">
                  <Input
                    value={subsearchValue}
                    onChange={(e) => setSubsearchValue(e.target.value)}
                    placeholder="Refinar..."
                    className="h-7 text-xs"
                    autoFocus
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        handleSubsearchSubmit(entry.id, entry.query);
                      }
                      if (e.key === "Escape") {
                        setSubsearchId(null);
                        setSubsearchValue("");
                      }
                    }}
                  />
                </div>
              )}
            </div>
          ))}
        </div>
      </ScrollArea>
    </div>
  );
}
