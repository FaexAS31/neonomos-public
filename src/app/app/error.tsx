"use client";

import { Button } from "@/components/ui/button";

export default function AppError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-4 py-20">
      <h2 className="text-xl font-semibold">Error al cargar</h2>
      <p className="max-w-md text-center text-sm text-muted-foreground">
        Ocurrió un error al cargar esta sección. Intenta de nuevo o regresa al
        inicio.
      </p>
      <div className="flex gap-3">
        <Button onClick={reset}>Reintentar</Button>
        <Button variant="outline" asChild>
          <a href="/app">Inicio</a>
        </Button>
      </div>
    </div>
  );
}
