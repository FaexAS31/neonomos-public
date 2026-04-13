"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function ArticleError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-4 p-8 text-center">
      <h2 className="text-xl font-semibold">Error al cargar el artículo</h2>
      <p className="max-w-md text-sm text-muted-foreground">
        {error.message || "No se pudo cargar el artículo. Intenta de nuevo."}
      </p>
      <div className="flex gap-3">
        <Button onClick={reset}>Reintentar</Button>
        <Link href="/app">
          <Button variant="outline">Volver al inicio</Button>
        </Link>
      </div>
    </div>
  );
}
