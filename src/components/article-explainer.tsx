"use client";

import { useReducer, useCallback, useRef } from "react";
import { useTrackEvent } from "@/hooks/use-track-event";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Lightbulb,
  MessageCircle,
  Scale,
  ChevronDown,
  ChevronUp,
  Loader2,
  Send,
} from "lucide-react";

type Mode = "explain" | "simplify" | "practical";

type State = {
  activeMode: Mode | null;
  content: string;
  loading: boolean;
  error: string | null;
  collapsed: boolean;
  cached: boolean;
  followupInput: string;
  followupContent: string;
  followupLoading: boolean;
};

type Action =
  | { type: "start"; mode: Mode }
  | { type: "chunk"; text: string }
  | { type: "done"; cached?: boolean }
  | { type: "error"; error: string }
  | { type: "toggle_collapse" }
  | { type: "reset" }
  | { type: "set_followup_input"; value: string }
  | { type: "followup_start" }
  | { type: "followup_chunk"; text: string }
  | { type: "followup_done" }
  | { type: "followup_error"; error: string };

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case "start":
      return {
        ...state,
        activeMode: action.mode,
        content: "",
        loading: true,
        error: null,
        collapsed: false,
        cached: false,
        followupContent: "",
      };
    case "chunk":
      return { ...state, content: state.content + action.text };
    case "done":
      return { ...state, loading: false, cached: action.cached ?? false };
    case "error":
      return { ...state, loading: false, error: action.error };
    case "toggle_collapse":
      return { ...state, collapsed: !state.collapsed };
    case "reset":
      return {
        ...state,
        activeMode: null,
        content: "",
        loading: false,
        error: null,
        collapsed: false,
        followupContent: "",
      };
    case "set_followup_input":
      return { ...state, followupInput: action.value };
    case "followup_start":
      return {
        ...state,
        followupLoading: true,
        followupContent: "",
      };
    case "followup_chunk":
      return {
        ...state,
        followupContent: state.followupContent + action.text,
      };
    case "followup_done":
      return { ...state, followupLoading: false, followupInput: "" };
    case "followup_error":
      return {
        ...state,
        followupLoading: false,
        error: action.error,
      };
  }
}

const MODES: { key: Mode; label: string; icon: typeof Lightbulb }[] = [
  { key: "explain", label: "Explicar", icon: Lightbulb },
  { key: "simplify", label: "Simplificar", icon: MessageCircle },
  { key: "practical", label: "Practica", icon: Scale },
];

async function consumeSSE(
  articleId: string,
  mode: string,
  dispatch: React.Dispatch<Action>,
  chunkType: "chunk" | "followup_chunk",
  question?: string
) {
  const res = await fetch(`/api/articulos/${articleId}/explicar`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mode, question }),
  });

  if (!res.ok) {
    // Check if it's a JSON response (cached result)
    const contentType = res.headers.get("content-type");
    if (contentType?.includes("application/json")) {
      const data = await res.json();
      throw new Error(data.error || "Error al generar explicacion");
    }
    throw new Error("Error al generar explicacion");
  }

  // Check if cached JSON response
  const contentType = res.headers.get("content-type");
  if (contentType?.includes("application/json")) {
    const data = await res.json();
    dispatch({ type: chunkType, text: data.content });
    return { cached: true };
  }

  // Stream SSE
  const reader = res.body?.getReader();
  if (!reader) throw new Error("No stream");

  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() || "";

    for (const line of lines) {
      if (!line.startsWith("data: ")) continue;
      const json = line.slice(6);
      try {
        const data = JSON.parse(json);
        if (data.text) {
          dispatch({ type: chunkType, text: data.text });
        }
        if (data.error) {
          throw new Error(data.error);
        }
      } catch (e) {
        if (e instanceof Error && e.message !== json) throw e;
      }
    }
  }

  return { cached: false };
}

interface ArticleExplainerProps {
  articleId: string;
}

export function ArticleExplainer({ articleId }: ArticleExplainerProps) {
  const [state, dispatch] = useReducer(reducer, {
    activeMode: null,
    content: "",
    loading: false,
    error: null,
    collapsed: false,
    cached: false,
    followupInput: "",
    followupContent: "",
    followupLoading: false,
  });

  const abortRef = useRef<AbortController | null>(null);
  const trackEvent = useTrackEvent();

  const handleMode = useCallback(
    async (mode: Mode) => {
      if (state.activeMode === mode && state.content) {
        dispatch({ type: "toggle_collapse" });
        return;
      }

      abortRef.current?.abort();
      abortRef.current = new AbortController();

      dispatch({ type: "start", mode });
      trackEvent("explanation_request", { articleId, mode });

      try {
        const result = await consumeSSE(
          articleId,
          mode,
          dispatch,
          "chunk"
        );
        dispatch({ type: "done", cached: result.cached });
      } catch (e) {
        dispatch({
          type: "error",
          error: e instanceof Error ? e.message : "Error desconocido",
        });
      }
    },
    [articleId, state.activeMode, state.content, trackEvent]
  );

  const handleFollowup = useCallback(async () => {
    if (!state.followupInput.trim()) return;

    dispatch({ type: "followup_start" });
    trackEvent("explanation_followup", { articleId });

    try {
      await consumeSSE(
        articleId,
        "followup",
        dispatch,
        "followup_chunk",
        state.followupInput
      );
      dispatch({ type: "followup_done" });
    } catch (e) {
      dispatch({
        type: "followup_error",
        error: e instanceof Error ? e.message : "Error desconocido",
      });
    }
  }, [articleId, state.followupInput, trackEvent]);

  return (
    <div className="space-y-3">
      {/* Mode tabs */}
      <div className="flex items-center gap-2">
        <span className="text-sm font-medium text-muted-foreground">IA:</span>
        {MODES.map(({ key, label, icon: Icon }) => (
          <Button
            key={key}
            variant={state.activeMode === key ? "default" : "outline"}
            size="sm"
            className="gap-1.5"
            onClick={() => handleMode(key)}
            disabled={state.loading && state.activeMode !== key}
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
          </Button>
        ))}
      </div>

      {/* Content */}
      {state.activeMode && (state.content || state.loading || state.error) && (
        <Card>
          <CardContent className="pt-4">
            {/* Collapse toggle */}
            {state.content && !state.loading && (
              <button
                className="mb-2 flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                onClick={() => dispatch({ type: "toggle_collapse" })}
              >
                {state.collapsed ? (
                  <>
                    <ChevronDown className="h-3 w-3" /> Mostrar explicacion
                  </>
                ) : (
                  <>
                    <ChevronUp className="h-3 w-3" /> Ocultar
                  </>
                )}
              </button>
            )}

            {/* Loading */}
            {state.loading && !state.content && (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Generando explicacion...
              </div>
            )}

            {/* Error */}
            {state.error && (
              <p className="text-sm text-destructive">{state.error}</p>
            )}

            {/* Main content */}
            {!state.collapsed && state.content && (
              <div className="prose prose-sm max-w-none dark:prose-invert">
                <div
                  dangerouslySetInnerHTML={{
                    __html: formatMarkdown(state.content),
                  }}
                />
                {state.loading && (
                  <span className="inline-block h-4 w-1 animate-pulse bg-foreground" />
                )}
              </div>
            )}

            {/* Followup */}
            {!state.collapsed && state.content && !state.loading && (
              <div className="mt-4 space-y-2 border-t pt-3">
                {state.followupContent && (
                  <div className="prose prose-sm max-w-none dark:prose-invert">
                    <div
                      dangerouslySetInnerHTML={{
                        __html: formatMarkdown(state.followupContent),
                      }}
                    />
                    {state.followupLoading && (
                      <span className="inline-block h-4 w-1 animate-pulse bg-foreground" />
                    )}
                  </div>
                )}
                <div className="flex gap-2">
                  <Input
                    placeholder="Pregunta de seguimiento..."
                    value={state.followupInput}
                    onChange={(e) =>
                      dispatch({
                        type: "set_followup_input",
                        value: e.target.value,
                      })
                    }
                    onKeyDown={(e) => {
                      if (e.key === "Enter") handleFollowup();
                    }}
                    disabled={state.followupLoading}
                    className="text-sm"
                  />
                  <Button
                    size="sm"
                    onClick={handleFollowup}
                    disabled={
                      state.followupLoading || !state.followupInput.trim()
                    }
                  >
                    {state.followupLoading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Send className="h-3.5 w-3.5" />
                    )}
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

/** Minimal markdown to HTML (bold, headings, lists) */
function formatMarkdown(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/^### (.+)$/gm, '<h3 class="text-sm font-semibold mt-3 mb-1">$1</h3>')
    .replace(/^## (.+)$/gm, '<h3 class="text-base font-semibold mt-4 mb-1">$1</h3>')
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/^- (.+)$/gm, '<li class="ml-4 list-disc text-sm">$1</li>')
    .replace(/^(\d+)\. (.+)$/gm, '<li class="ml-4 list-decimal text-sm">$2</li>')
    .replace(/\n{2,}/g, '<br/><br/>')
    .replace(/\n/g, "<br/>");
}
