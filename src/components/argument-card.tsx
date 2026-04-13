"use client";

import { useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Trash2,
  ChevronDown,
  ChevronUp,
  GripVertical,
  FileText,
  Check,
} from "lucide-react";

export interface ArgumentSourceData {
  id: string;
  sourceType: string;
  sourceId: string;
  excerpt: string | null;
  position: number;
}

export interface CaseArgumentData {
  id: string;
  title: string;
  argumentType: string;
  position: number;
  content: string;
  status: string;
  createdAt: string;
  updatedAt: string;
  sources: ArgumentSourceData[];
}

const TYPE_LABELS: Record<string, string> = {
  claim: "Pretension",
  defense: "Defensa",
  constitutional: "Constitucional",
  procedural: "Procesal",
};

const STATUS_LABELS: Record<string, string> = {
  draft: "Borrador",
  review: "Revision",
  final: "Final",
};

const STATUS_VARIANTS: Record<string, "default" | "secondary" | "outline"> = {
  draft: "secondary",
  review: "outline",
  final: "default",
};

interface ArgumentCardProps {
  argument: CaseArgumentData;
  onUpdate: (
    argId: string,
    data: Partial<CaseArgumentData>
  ) => Promise<void>;
  onDelete: (argId: string) => void;
  onRemoveSource: (argId: string, sourceId: string) => void;
}

export function ArgumentCard({
  argument,
  onUpdate,
  onDelete,
  onRemoveSource,
}: ArgumentCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editContent, setEditContent] = useState(argument.content);

  const handleSave = async () => {
    await onUpdate(argument.id, { content: editContent });
    setEditing(false);
  };

  const cycleStatus = async () => {
    const order = ["draft", "review", "final"];
    const idx = order.indexOf(argument.status);
    const next = order[(idx + 1) % order.length];
    await onUpdate(argument.id, { status: next });
  };

  return (
    <Card className="group">
      <CardContent className="py-3">
        {/* Header */}
        <div className="flex items-center gap-2">
          <GripVertical className="h-4 w-4 shrink-0 cursor-grab text-muted-foreground/50" />

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium truncate">
                {argument.title}
              </span>
              <Badge variant="outline" className="shrink-0 text-[10px]">
                {TYPE_LABELS[argument.argumentType] || argument.argumentType}
              </Badge>
              <Badge
                variant={STATUS_VARIANTS[argument.status] || "secondary"}
                className="shrink-0 cursor-pointer text-[10px]"
                onClick={cycleStatus}
              >
                {STATUS_LABELS[argument.status] || argument.status}
              </Badge>
            </div>
            {argument.sources.length > 0 && (
              <div className="mt-1 flex items-center gap-1 text-[10px] text-muted-foreground">
                <FileText className="h-3 w-3" />
                {argument.sources.length} fuente
                {argument.sources.length !== 1 ? "s" : ""}
              </div>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7 text-muted-foreground opacity-0 group-hover:opacity-100"
              onClick={() => onDelete(argument.id)}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>

        {/* Expanded content */}
        {expanded && (
          <div className="mt-3 space-y-3 border-t pt-3">
            {/* Content */}
            {editing ? (
              <div className="space-y-2">
                <textarea
                  className="w-full min-h-[120px] rounded-md border bg-background p-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                  value={editContent}
                  onChange={(e) => setEditContent(e.target.value)}
                />
                <div className="flex gap-2">
                  <Button size="sm" onClick={handleSave}>
                    <Check className="mr-1 h-3 w-3" />
                    Guardar
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setEditContent(argument.content);
                      setEditing(false);
                    }}
                  >
                    Cancelar
                  </Button>
                </div>
              </div>
            ) : (
              <div
                className="cursor-pointer rounded-md p-2 text-sm hover:bg-accent/50"
                onClick={() => setEditing(true)}
              >
                {argument.content ? (
                  <p className="whitespace-pre-wrap">{argument.content}</p>
                ) : (
                  <p className="italic text-muted-foreground">
                    Haz clic para agregar contenido...
                  </p>
                )}
              </div>
            )}

            {/* Sources */}
            {argument.sources.length > 0 && (
              <div className="space-y-1">
                <p className="text-xs font-medium text-muted-foreground">
                  Fuentes:
                </p>
                {argument.sources.map((source) => (
                  <div
                    key={source.id}
                    className="group/source flex items-start gap-2 rounded-md bg-muted/50 px-2 py-1.5 text-xs"
                  >
                    <Badge variant="outline" className="shrink-0 text-[9px]">
                      {source.sourceType}
                    </Badge>
                    <span className="min-w-0 flex-1 truncate">
                      {source.excerpt || source.sourceId}
                    </span>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-5 w-5 shrink-0 opacity-0 group-hover/source:opacity-100"
                      onClick={() =>
                        onRemoveSource(argument.id, source.id)
                      }
                    >
                      <Trash2 className="h-3 w-3" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
