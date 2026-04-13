"use client";

import { useState } from "react";
import {
  BookOpen,
  ListChecks,
  Scale,
  Gavel,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import type { KnowledgePath } from "@/types";

interface GuidedKnowledgePathProps {
  knowledgePath: KnowledgePath | null;
}

function PathSection({
  icon,
  title,
  defaultOpen,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  defaultOpen: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div className="relative pl-6">
      {/* Vertical connector line */}
      <div className="absolute left-[11px] top-0 bottom-0 w-px bg-border" />
      {/* Dot on the line */}
      <div className="absolute left-[7px] top-[10px] h-[9px] w-[9px] rounded-full border-2 border-primary bg-background" />

      <button
        type="button"
        className="flex w-full items-center gap-2 text-left"
        onClick={() => setOpen(!open)}
      >
        {icon}
        <span className="text-sm font-medium">{title}</span>
        {open ? (
          <ChevronUp className="ml-auto h-3.5 w-3.5 text-muted-foreground" />
        ) : (
          <ChevronDown className="ml-auto h-3.5 w-3.5 text-muted-foreground" />
        )}
      </button>

      {open && <div className="mt-2 pb-4">{children}</div>}
      {!open && <div className="pb-2" />}
    </div>
  );
}

export function GuidedKnowledgePath({
  knowledgePath,
}: GuidedKnowledgePathProps) {
  if (!knowledgePath) {
    return null;
  }

  return (
    <div className="space-y-3">
      <h2 className="text-base font-semibold">Ruta de conocimiento</h2>

      <div className="space-y-0">
        {/* Core concept — open by default */}
        <PathSection
          icon={<BookOpen className="h-4 w-4 text-blue-600 dark:text-blue-400" />}
          title="Concepto central"
          defaultOpen={true}
        >
          {knowledgePath.coreConcept ? (
            <p className="text-sm leading-relaxed text-muted-foreground">
              {knowledgePath.coreConcept}
            </p>
          ) : (
            <p className="text-sm italic text-muted-foreground/60">
              Pendiente de generacion
            </p>
          )}
        </PathSection>

        {/* Legal requirements — closed by default */}
        <PathSection
          icon={<ListChecks className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />}
          title="Requisitos legales"
          defaultOpen={false}
        >
          {knowledgePath.legalRequirements.length > 0 ? (
            <ul className="space-y-2">
              {knowledgePath.legalRequirements.map((req, i) => (
                <li key={i} className="text-sm">
                  <span className="font-medium">{req.element}</span>
                  <span className="text-muted-foreground">
                    {" — "}
                    {req.explanation}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm italic text-muted-foreground/60">
              Sin requisitos identificados
            </p>
          )}
        </PathSection>

        {/* Case interpretations — closed by default */}
        <PathSection
          icon={<Scale className="h-4 w-4 text-amber-600 dark:text-amber-400" />}
          title="Interpretaciones jurisprudenciales"
          defaultOpen={false}
        >
          {knowledgePath.caseInterpretations.length > 0 ? (
            <ul className="space-y-3">
              {knowledgePath.caseInterpretations.map((interp, i) => (
                <li key={i} className="text-sm">
                  <p className="font-medium">{interp.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {interp.reference}
                  </p>
                  <p className="mt-1 text-muted-foreground">
                    {interp.summary}
                  </p>
                  {interp.sourceUrl && (
                    <a
                      href={interp.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-1 inline-block text-xs text-primary underline"
                    >
                      Ver fuente
                    </a>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm italic text-muted-foreground/60">
              Proximamente — requiere datos de jurisprudencia
            </p>
          )}
        </PathSection>

        {/* Jurisprudential meaning — closed by default */}
        <PathSection
          icon={<Gavel className="h-4 w-4 text-purple-600 dark:text-purple-400" />}
          title="Significado jurisprudencial"
          defaultOpen={false}
        >
          {knowledgePath.jurisprudentialMeaning ? (
            <p className="text-sm leading-relaxed text-muted-foreground">
              {knowledgePath.jurisprudentialMeaning}
            </p>
          ) : (
            <p className="text-sm italic text-muted-foreground/60">
              Proximamente — requiere datos de jurisprudencia
            </p>
          )}
        </PathSection>
      </div>
    </div>
  );
}
