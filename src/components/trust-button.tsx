"use client";

import { useState, useCallback } from "react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import {
  ShieldCheck,
  ShieldAlert,
  ExternalLink,
  FileText,
  Loader2,
} from "lucide-react";

interface SourceMetadata {
  articleId: string;
  sourceUrl: string | null;
  sourcePageNum: number | null;
  verificationStatus: string | null;
  lastVerifiedAt: string | null;
  sourceFragment: string | null;
  hasRawContent: boolean;
  document?: {
    id: string;
    sourceUrl: string;
    fetchedAt: string;
    checksum: string;
    sourceType: string;
    contentSize: number;
  };
}

interface TrustButtonProps {
  articleId: string;
  sourceUrl: string | null;
  hasSourceDocument: boolean;
  verificationStatus: string;
}

export function TrustButton({
  articleId,
  sourceUrl,
  hasSourceDocument,
  verificationStatus,
}: TrustButtonProps) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [metadata, setMetadata] = useState<SourceMetadata | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isVerified = verificationStatus === "verified";

  const handleOpen = useCallback(async () => {
    // If no source document, just open external link
    if (!hasSourceDocument && sourceUrl) {
      window.open(sourceUrl, "_blank", "noopener,noreferrer");
      return;
    }

    // Nothing to show
    if (!hasSourceDocument && !sourceUrl) return;

    setOpen(true);
    setLoading(true);
    setError(null);

    try {
      const res = await fetch(
        `/api/articulos/${encodeURIComponent(articleId)}/source`
      );
      if (!res.ok) throw new Error("Error al cargar fuente");
      const data = await res.json();
      setMetadata(data);
    } catch {
      setError("No se pudo cargar el documento fuente");
    } finally {
      setLoading(false);
    }
  }, [articleId, hasSourceDocument, sourceUrl]);

  const rawContentUrl = `/api/articulos/${encodeURIComponent(articleId)}/source?raw=true`;

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        className="gap-1.5"
        onClick={handleOpen}
        disabled={!hasSourceDocument && !sourceUrl}
      >
        {isVerified ? (
          <ShieldCheck className="h-4 w-4 text-green-600" />
        ) : (
          <ShieldAlert className="h-4 w-4 text-amber-500" />
        )}
        <span className="hidden sm:inline">
          {hasSourceDocument
            ? isVerified
              ? "Fuente verificada"
              : "Verificar fuente"
            : "Ver fuente oficial"}
        </span>
        {!hasSourceDocument && <ExternalLink className="h-3 w-3" />}
      </Button>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" className="w-full sm:max-w-2xl overflow-y-auto">
          <SheetHeader>
            <SheetTitle className="flex items-center gap-2">
              <FileText className="h-5 w-5" />
              Documento fuente
            </SheetTitle>
          </SheetHeader>

          <div className="mt-4 space-y-4">
            {loading && (
              <div className="flex items-center justify-center py-12">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
              </div>
            )}

            {error && (
              <div className="rounded-lg border border-destructive/50 bg-destructive/10 px-4 py-3 text-sm text-destructive">
                {error}
              </div>
            )}

            {metadata && !loading && (
              <>
                {/* Metadata bar */}
                <div className="space-y-2 rounded-lg border bg-muted/50 p-3 text-sm">
                  {metadata.sourceUrl && (
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-muted-foreground">
                        URL:
                      </span>
                      <a
                        href={metadata.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 truncate text-primary underline"
                      >
                        {metadata.sourceUrl.length > 60
                          ? metadata.sourceUrl.slice(0, 60) + "..."
                          : metadata.sourceUrl}
                        <ExternalLink className="h-3 w-3 shrink-0" />
                      </a>
                    </div>
                  )}
                  {metadata.document && (
                    <>
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-muted-foreground">
                          Descargado:
                        </span>
                        <span>
                          {new Date(
                            metadata.document.fetchedAt
                          ).toLocaleDateString("es-MX", {
                            day: "numeric",
                            month: "long",
                            year: "numeric",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-muted-foreground">
                          Checksum:
                        </span>
                        <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">
                          {metadata.document.checksum.slice(0, 16)}...
                        </code>
                      </div>
                      <div className="flex items-center gap-3">
                        <Badge variant="secondary">
                          {metadata.document.sourceType.toUpperCase()}
                        </Badge>
                        <span className="text-xs text-muted-foreground">
                          {(
                            metadata.document.contentSize /
                            1024
                          ).toFixed(0)}{" "}
                          KB
                        </span>
                      </div>
                    </>
                  )}
                  {metadata.lastVerifiedAt && (
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-muted-foreground">
                        Verificado:
                      </span>
                      <span>
                        {new Date(
                          metadata.lastVerifiedAt
                        ).toLocaleDateString("es-MX", {
                          day: "numeric",
                          month: "long",
                          year: "numeric",
                        })}
                      </span>
                    </div>
                  )}
                </div>

                {/* Source content viewer */}
                {metadata.hasRawContent && metadata.document && (
                  <div className="space-y-2">
                    <h3 className="text-sm font-medium">
                      Contenido original
                    </h3>
                    <div className="h-[60vh] overflow-hidden rounded-lg border">
                      {metadata.document.sourceType === "pdf" ? (
                        <object
                          data={rawContentUrl}
                          type="application/pdf"
                          className="h-full w-full"
                        >
                          <div className="flex h-full items-center justify-center p-4 text-center text-sm text-muted-foreground">
                            <div>
                              <p>
                                Tu navegador no puede mostrar el PDF.
                              </p>
                              <a
                                href={rawContentUrl}
                                className="mt-2 inline-block text-primary underline"
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                Descargar PDF
                              </a>
                            </div>
                          </div>
                        </object>
                      ) : (
                        <iframe
                          src={rawContentUrl}
                          sandbox="allow-same-origin"
                          className="h-full w-full"
                          title="Documento fuente HTML"
                        />
                      )}
                    </div>
                  </div>
                )}

                {/* Fallback: link to external source */}
                {!metadata.hasRawContent && metadata.sourceUrl && (
                  <div className="rounded-lg border bg-muted/30 p-4 text-center">
                    <p className="text-sm text-muted-foreground">
                      El documento fuente aun no ha sido almacenado.
                    </p>
                    <Button
                      variant="outline"
                      size="sm"
                      className="mt-3 gap-1.5"
                      asChild
                    >
                      <a
                        href={metadata.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Abrir fuente oficial
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </Button>
                  </div>
                )}
              </>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
