import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Página no encontrada — Neonomos",
  description: "La página que buscas no existe o fue movida.",
  robots: { index: false, follow: true },
};

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 px-4">
      <h1 className="text-6xl font-bold text-muted-foreground">404</h1>
      <h2 className="text-xl font-semibold">Página no encontrada</h2>
      <p className="max-w-md text-center text-sm text-muted-foreground">
        La página que buscas no existe o fue movida.
      </p>
      <div className="flex gap-3">
        <Link href="/">
          <Button>Ir al inicio</Button>
        </Link>
        <Link href="/app">
          <Button variant="outline">Ir a la app</Button>
        </Link>
      </div>
    </div>
  );
}
