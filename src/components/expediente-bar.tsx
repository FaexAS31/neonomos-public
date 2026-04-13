"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Briefcase,
  Check,
  ChevronDown,
  ExternalLink,
  Info,
  Plus,
  StickyNote,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useExpedienteContext } from "@/contexts/expediente-context";
import { cn } from "@/lib/utils";

export function ExpedienteBar() {
  const {
    cases,
    activeCaseId,
    activeCase,
    setActiveCaseId,
    createCase,
    loading,
  } = useExpedienteContext();
  const [expanded, setExpanded] = useState(true);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");

  const handleCreate = async () => {
    if (!newName.trim()) return;
    await createCase(newName.trim());
    setNewName("");
    setCreating(false);
  };

  const inactiveCases = cases.filter((c) => c.id !== activeCaseId);

  if (loading && !activeCase) return null;

  return (
    <TooltipProvider>
    <div className="min-w-56 max-w-80 rounded-lg border bg-background shadow-md">
      {/* Header — entire bar is the toggle */}
      <button
        onClick={() => setExpanded(!expanded)}
        className="flex w-full items-center gap-2 px-3 py-2 text-xs hover:bg-accent/50 transition-colors rounded-t-lg"
        aria-expanded={expanded}
      >
        <Tooltip>
          <TooltipTrigger asChild>
            <span
              className="shrink-0 text-muted-foreground hover:text-foreground transition-colors"
              onClick={(e) => e.stopPropagation()}
            >
              <Info className="h-3.5 w-3.5" />
            </span>
          </TooltipTrigger>
          <TooltipContent side="bottom" align="start" className="max-w-64 text-left space-y-1 px-3 py-2">
            <p className="font-medium">¿Qué es un expediente?</p>
            <p>
              Un expediente agrupa artículos, notas y conexiones que necesitas para un caso o tema específico. Todo es privado y solo tú puedes verlo.
            </p>
          </TooltipContent>
        </Tooltip>
        <span className="text-muted-foreground whitespace-nowrap">Expediente activo</span>
        <span className="text-muted-foreground">·</span>
        {activeCase ? (
          <>
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-green-500" />
            <span className="font-medium">{activeCase.name}</span>
          </>
        ) : (
          <span className="text-muted-foreground italic">ninguno</span>
        )}
        <ChevronDown
          className={cn(
            "ml-auto h-3 w-3 shrink-0 text-muted-foreground transition-transform duration-200",
            !expanded && "-rotate-90"
          )}
        />
      </button>

      {/* Expanded content */}
      {expanded && (
        <div className="border-t px-3 py-2.5 space-y-2">
          {/* Active — link to details */}
          {activeCase && (
            <Link
              href={`/app/expedientes/${activeCase.id}`}
              className="flex items-center gap-2 rounded-md bg-muted/50 px-2 py-1.5 hover:bg-muted transition-colors min-w-0"
            >
              {activeCase.isDefault
                ? <StickyNote className="h-3 w-3 shrink-0 text-muted-foreground" />
                : <Briefcase className="h-3 w-3 shrink-0 text-primary" />
              }
              <div className="min-w-0 flex-1">
                <span className="text-xs font-medium truncate block">{activeCase.name}</span>
                <span className="text-[10px] text-muted-foreground">
                  {activeCase.articleCount} art. · {activeCase.noteCount} notas
                </span>
              </div>
              <ExternalLink className="h-3 w-3 shrink-0 text-muted-foreground" />
            </Link>
          )}

          {/* Switch to other */}
          {inactiveCases.length > 0 && (
            <div className="space-y-1">
              <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                Cambiar a
              </p>
              <div className="space-y-0.5">
                {inactiveCases.slice(0, 4).map((c) => (
                  <button
                    key={c.id}
                    onClick={() => setActiveCaseId(c.id)}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1 text-xs text-foreground/80 hover:bg-accent transition-colors"
                  >
                    {c.isDefault
                      ? <StickyNote className="h-3 w-3 shrink-0 text-muted-foreground" />
                      : <Briefcase className="h-3 w-3 shrink-0 text-muted-foreground" />
                    }
                    <span className="truncate">{c.name}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Create */}
          {creating ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleCreate();
              }}
              className="flex gap-1"
            >
              <Input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Nombre..."
                aria-label="Nombre del nuevo expediente"
                className="h-7 text-xs"
                autoFocus
              />
              <Button
                type="submit"
                size="icon"
                className="h-7 w-7 shrink-0"
                disabled={!newName.trim()}
              >
                <Check className="h-3 w-3" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-7 w-7 shrink-0"
                onClick={() => { setCreating(false); setNewName(""); }}
              >
                <X className="h-3 w-3" />
              </Button>
            </form>
          ) : (
            <div className="flex items-center gap-2">
              <button
                onClick={() => setCreating(true)}
                className="flex items-center gap-1 text-[10px] text-muted-foreground hover:text-foreground transition-colors"
              >
                <Plus className="h-3 w-3" />
                Nuevo expediente
              </button>
              {cases.length > 4 && (
                <>
                  <span className="text-muted-foreground/40">·</span>
                  <Link
                    href="/app/expedientes"
                    className="text-[10px] text-muted-foreground hover:text-foreground transition-colors"
                  >
                    Ver todos
                  </Link>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </div>
    </TooltipProvider>
  );
}
