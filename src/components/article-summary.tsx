"use client";

import { useState } from "react";
import { Lightbulb, ChevronDown, ChevronUp } from "lucide-react";

interface ArticleSummaryProps {
  summary: string | null;
}

export function ArticleSummary({ summary }: ArticleSummaryProps) {
  const [expanded, setExpanded] = useState(true);

  if (!summary) return null;

  return (
    <div className="rounded-r-lg border-l-2 border-l-blue-500 bg-blue-50/50 px-4 py-3 dark:bg-blue-950/20">
      <button
        type="button"
        className="flex w-full items-center gap-2 text-left"
        onClick={() => setExpanded(!expanded)}
      >
        <Lightbulb className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
        <span className="text-sm font-medium text-blue-900 dark:text-blue-200">
          Resumen
        </span>
        {expanded ? (
          <ChevronUp className="ml-auto h-3.5 w-3.5 text-blue-400" />
        ) : (
          <ChevronDown className="ml-auto h-3.5 w-3.5 text-blue-400" />
        )}
      </button>
      {expanded && (
        <div className="mt-2 pl-6">
          <p className="text-sm leading-relaxed text-blue-950/80 dark:text-blue-100/80">
            {summary}
          </p>
        </div>
      )}
    </div>
  );
}
