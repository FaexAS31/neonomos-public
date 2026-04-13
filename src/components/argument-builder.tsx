"use client";

import { useEffect, useReducer, useCallback, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Loader2, Plus, Sparkles, Scale } from "lucide-react";
import { useTrackEvent } from "@/hooks/use-track-event";
import {
  ArgumentCard,
  type CaseArgumentData,
} from "@/components/argument-card";

type State = {
  arguments: CaseArgumentData[];
  loading: boolean;
  error: string | null;
};

type Action =
  | { type: "fetch" }
  | { type: "success"; data: CaseArgumentData[] }
  | { type: "error"; error: string }
  | { type: "add"; argument: CaseArgumentData }
  | { type: "update"; id: string; data: Partial<CaseArgumentData> }
  | { type: "remove"; id: string }
  | { type: "remove_source"; argId: string; sourceId: string };

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case "fetch":
      return { ...state, loading: true, error: null };
    case "success":
      return { arguments: action.data, loading: false, error: null };
    case "error":
      return { ...state, loading: false, error: action.error };
    case "add":
      return {
        ...state,
        arguments: [...state.arguments, action.argument],
      };
    case "update":
      return {
        ...state,
        arguments: state.arguments.map((a) =>
          a.id === action.id ? { ...a, ...action.data } : a
        ),
      };
    case "remove":
      return {
        ...state,
        arguments: state.arguments.filter((a) => a.id !== action.id),
      };
    case "remove_source":
      return {
        ...state,
        arguments: state.arguments.map((a) =>
          a.id === action.argId
            ? {
                ...a,
                sources: a.sources.filter((s) => s.id !== action.sourceId),
              }
            : a
        ),
      };
  }
}

interface ArgumentBuilderProps {
  caseId: string;
}

export function ArgumentBuilder({ caseId }: ArgumentBuilderProps) {
  const [state, dispatch] = useReducer(reducer, {
    arguments: [],
    loading: true,
    error: null,
  });

  const [newTitle, setNewTitle] = useState("");
  const [newType, setNewType] = useState("claim");
  const [generating, setGenerating] = useState(false);
  const trackEvent = useTrackEvent();
  const [genDescription, setGenDescription] = useState("");
  const [showGenerate, setShowGenerate] = useState(false);

  // Fetch arguments
  useEffect(() => {
    let cancelled = false;
    dispatch({ type: "fetch" });

    fetch(`/api/expedientes/${caseId}/argumentos`)
      .then((res) => {
        if (!res.ok) throw new Error("Error al cargar");
        return res.json();
      })
      .then((data) => {
        if (!cancelled) dispatch({ type: "success", data });
      })
      .catch((e) => {
        if (!cancelled)
          dispatch({ type: "error", error: e.message });
      });

    return () => {
      cancelled = true;
    };
  }, [caseId]);

  const handleCreate = useCallback(async () => {
    if (!newTitle.trim()) return;

    try {
      const res = await fetch(`/api/expedientes/${caseId}/argumentos`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: newTitle,
          argumentType: newType,
        }),
      });

      if (!res.ok) {
        const body = await res.json();
        throw new Error(body.error || "Error al crear");
      }

      const argument = await res.json();
      dispatch({ type: "add", argument });
      trackEvent("argument_create", { caseId, argumentType: newType });
      setNewTitle("");
    } catch (e) {
      dispatch({
        type: "error",
        error: e instanceof Error ? e.message : "Error desconocido",
      });
    }
  }, [caseId, newTitle, newType, trackEvent]);

  const handleUpdate = useCallback(
    async (argId: string, data: Partial<CaseArgumentData>) => {
      try {
        const res = await fetch(
          `/api/expedientes/${caseId}/argumentos/${argId}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(data),
          }
        );
        if (res.ok) {
          dispatch({ type: "update", id: argId, data });
          if (data.content !== undefined) {
            trackEvent("argument_edit", { argumentId: argId, hasContent: !!data.content });
          }
          if (data.status !== undefined) {
            trackEvent("argument_status_change", { argumentId: argId, to: data.status });
          }
        }
      } catch {
        // Silently fail — UI state stays unchanged
      }
    },
    [caseId, trackEvent]
  );

  const handleDelete = useCallback(
    async (argId: string) => {
      if (!window.confirm("¿Eliminar este argumento?")) return;
      try {
        const res = await fetch(
          `/api/expedientes/${caseId}/argumentos/${argId}`,
          { method: "DELETE" }
        );
        if (res.ok) {
          dispatch({ type: "remove", id: argId });
        }
      } catch {
        // Silently fail
      }
    },
    [caseId]
  );

  const handleRemoveSource = useCallback(
    async (argId: string, sourceId: string) => {
      try {
        const res = await fetch(
          `/api/expedientes/${caseId}/argumentos/${argId}/fuentes?sourceId=${sourceId}`,
          { method: "DELETE" }
        );
        if (res.ok) {
          dispatch({ type: "remove_source", argId, sourceId });
        }
      } catch {
        // Silently fail
      }
    },
    [caseId]
  );

  const handleGenerate = useCallback(async () => {
    if (!genDescription.trim()) return;
    setGenerating(true);
    trackEvent("argument_ai_generate", { caseId, argumentType: newType });

    try {
      const res = await fetch(
        `/api/expedientes/${caseId}/argumentos/generar`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            description: genDescription,
            argumentType: newType,
          }),
        }
      );

      if (!res.ok) {
        const body = await res.json();
        throw new Error(body.error || "Error al generar");
      }

      // Read SSE stream and collect full text
      const reader = res.body?.getReader();
      if (!reader) throw new Error("No stream");

      const decoder = new TextDecoder();
      let buffer = "";
      let fullText = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          try {
            const data = JSON.parse(line.slice(6));
            if (data.text) fullText += data.text;
            if (data.error) throw new Error(data.error);
          } catch (e) {
            if (e instanceof Error && e.message !== line.slice(6)) throw e;
          }
        }
      }

      // Create the argument with generated content
      if (fullText) {
        const createRes = await fetch(
          `/api/expedientes/${caseId}/argumentos`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              title: genDescription.slice(0, 100),
              argumentType: newType,
              content: fullText,
            }),
          }
        );

        if (createRes.ok) {
          const argument = await createRes.json();
          dispatch({ type: "add", argument });
          setGenDescription("");
          setShowGenerate(false);
        }
      }
    } catch (e) {
      dispatch({
        type: "error",
        error: e instanceof Error ? e.message : "Error al generar",
      });
    } finally {
      setGenerating(false);
    }
  }, [caseId, genDescription, newType, trackEvent]);

  return (
    <div className="space-y-3">
      <h2 className="flex items-center gap-2 text-base font-semibold">
        <Scale className="h-4 w-4" />
        Argumentos ({state.arguments.length})
      </h2>

      {state.loading ? (
        <div className="space-y-2">
          {Array.from({ length: 2 }).map((_, i) => (
            <div key={i} className="h-16 animate-pulse rounded-lg bg-muted" />
          ))}
        </div>
      ) : (
        <>
          {state.error && (
            <p className="text-sm text-destructive">{state.error}</p>
          )}

          {/* Argument list */}
          {state.arguments.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Agrega argumentos para estructurar tu caso.
            </p>
          ) : (
            <div className="space-y-2">
              {state.arguments.map((arg) => (
                <ArgumentCard
                  key={arg.id}
                  argument={arg}
                  onUpdate={handleUpdate}
                  onDelete={handleDelete}
                  onRemoveSource={handleRemoveSource}
                />
              ))}
            </div>
          )}

          {/* Create new argument */}
          <div className="flex gap-2">
            <Input
              placeholder="Titulo del argumento..."
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleCreate();
              }}
              className="text-sm"
            />
            <select
              value={newType}
              onChange={(e) => setNewType(e.target.value)}
              className="h-9 w-[140px] rounded-md border bg-background px-2 text-sm"
            >
              <option value="claim">Pretension</option>
              <option value="defense">Defensa</option>
              <option value="constitutional">Constitucional</option>
              <option value="procedural">Procesal</option>
            </select>
            <Button
              size="sm"
              onClick={handleCreate}
              disabled={!newTitle.trim()}
            >
              <Plus className="mr-1 h-3.5 w-3.5" />
              Agregar
            </Button>
          </div>

          {/* AI generate */}
          {showGenerate ? (
            <Card>
              <CardContent className="py-3 space-y-2">
                <p className="text-sm font-medium">
                  Generar argumento con IA
                </p>
                <p className="text-xs text-muted-foreground">
                  La IA usara los articulos guardados en este expediente como
                  fundamento.
                </p>
                <Input
                  placeholder="Describe brevemente el argumento que necesitas..."
                  value={genDescription}
                  onChange={(e) => setGenDescription(e.target.value)}
                  className="text-sm"
                />
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    onClick={handleGenerate}
                    disabled={generating || !genDescription.trim()}
                  >
                    {generating ? (
                      <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="mr-1 h-3.5 w-3.5" />
                    )}
                    {generating ? "Generando..." : "Generar"}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setShowGenerate(false)}
                  >
                    Cancelar
                  </Button>
                </div>
              </CardContent>
            </Card>
          ) : (
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5"
              onClick={() => setShowGenerate(true)}
            >
              <Sparkles className="h-3.5 w-3.5" />
              Generar con IA
            </Button>
          )}
        </>
      )}
    </div>
  );
}
