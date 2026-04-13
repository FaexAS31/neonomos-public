"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
  BreadcrumbEllipsis,
} from "@/components/ui/breadcrumb";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

export interface BreadcrumbSegment {
  label: string;
  href?: string;
  /** Optional hierarchy level prefix: "book" | "title" | "chapter" */
  level?: "book" | "title" | "chapter";
}

interface AppBreadcrumbProps {
  segments: BreadcrumbSegment[];
}

const LEVEL_PREFIX: Record<string, string> = {
  book: "Lib.",
  title: "Tit.",
  chapter: "Cap.",
};

/** Max visible chars before truncation */
const MAX_LABEL_LEN = 40;

function truncateLabel(label: string, max: number): { text: string; truncated: boolean } {
  if (label.length <= max) return { text: label, truncated: false };
  // Cut at last space before max
  const cut = label.lastIndexOf(" ", max);
  const end = cut > max * 0.4 ? cut : max;
  return { text: label.slice(0, end) + "...", truncated: true };
}

function formatLabel(seg: BreadcrumbSegment): { display: string; full: string; truncated: boolean } {
  const full = seg.label;

  // For hierarchy levels, try to extract the number and show compact label
  if (seg.level) {
    const prefix = LEVEL_PREFIX[seg.level] || "";
    // Extract leading structure like "Libro CUARTO", "Título PRIMERO", "Capítulo I"
    const structureMatch = full.match(
      /^(libro|titulo|título|capitulo|capítulo|sección|seccion)\s+(\S+)/i
    );
    if (structureMatch) {
      const remainder = full.slice(structureMatch[0].length).trim();
      if (remainder) {
        const { text, truncated } = truncateLabel(remainder, MAX_LABEL_LEN - prefix.length - structureMatch[2].length - 4);
        return {
          display: `${prefix} ${structureMatch[2]} — ${text}`,
          full,
          truncated: truncated || full.length > MAX_LABEL_LEN,
        };
      }
      return {
        display: `${prefix} ${structureMatch[2]}`,
        full,
        truncated: false,
      };
    }

    // No structure match — just prefix + truncate
    const { text, truncated } = truncateLabel(full, MAX_LABEL_LEN);
    return { display: prefix ? `${prefix} ${text}` : text, full, truncated };
  }

  // Non-hierarchy segments (code name, article)
  const { text, truncated } = truncateLabel(full, MAX_LABEL_LEN);
  return { display: text, full, truncated };
}

export function AppBreadcrumb({ segments }: AppBreadcrumbProps) {
  const [showAll, setShowAll] = useState(false);

  const allSegments: BreadcrumbSegment[] = [
    { label: "Inicio", href: "/app" },
    ...segments,
  ];

  // On mobile, collapse middle segments (keep first, last 2)
  const COLLAPSE_THRESHOLD = 4;
  const shouldCollapse = allSegments.length > COLLAPSE_THRESHOLD && !showAll;
  const visibleSegments = shouldCollapse
    ? [
        allSegments[0],
        allSegments[1], // code name — always show
        null, // ellipsis marker
        ...allSegments.slice(-1),
      ]
    : allSegments;

  return (
    <Breadcrumb className="mb-4">
      <BreadcrumbList>
        {visibleSegments.map((seg, i) => {
          // Ellipsis
          if (seg === null) {
            const hiddenSegments = allSegments.slice(2, -1);
            return (
              <React.Fragment key="ellipsis">
                <BreadcrumbSeparator />
                <BreadcrumbItem>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        onClick={() => setShowAll(true)}
                        className="cursor-pointer"
                      >
                        <BreadcrumbEllipsis className="h-4 w-4" />
                      </button>
                    </TooltipTrigger>
                    <TooltipContent side="bottom" className="max-w-xs">
                      <div className="space-y-0.5 text-xs">
                        {hiddenSegments.map((s, j) => (
                          <p key={j} className="text-muted-foreground">
                            {s.label}
                          </p>
                        ))}
                      </div>
                    </TooltipContent>
                  </Tooltip>
                </BreadcrumbItem>
              </React.Fragment>
            );
          }

          const isLast = i === visibleSegments.length - 1;
          const { display, full, truncated } = formatLabel(seg);

          const content = isLast ? (
            <BreadcrumbPage className="font-medium">{display}</BreadcrumbPage>
          ) : seg.href ? (
            <BreadcrumbLink asChild>
              <Link href={seg.href}>{display}</Link>
            </BreadcrumbLink>
          ) : (
            <span className="text-muted-foreground">{display}</span>
          );

          return (
            <React.Fragment key={`${full}-${i}`}>
              {i > 0 && <BreadcrumbSeparator />}
              <BreadcrumbItem>
                {truncated ? (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span>{content}</span>
                    </TooltipTrigger>
                    <TooltipContent side="bottom" className="max-w-sm text-xs">
                      {full}
                    </TooltipContent>
                  </Tooltip>
                ) : (
                  content
                )}
              </BreadcrumbItem>
            </React.Fragment>
          );
        })}
      </BreadcrumbList>
    </Breadcrumb>
  );
}
