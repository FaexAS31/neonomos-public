"use client";

import { useEffect } from "react";
import Link from "next/link";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Global error:", error.digest ?? error.message);
  }, [error]);

  return (
    <html lang="es">
      <body className="flex min-h-screen items-center justify-center bg-white px-4 text-gray-900">
        <div className="w-full max-w-md text-center">
          <h1 className="text-2xl font-bold">Algo salió mal</h1>
          <p className="mt-2 text-gray-600">
            Ocurrió un error inesperado. Intenta recargar la página.
          </p>
          <p className="mt-4 text-sm text-gray-500">
            Si el problema persiste, contacta a soporte@neonomos.com
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <button
              onClick={reset}
              className="rounded-md bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-800"
            >
              Reintentar
            </button>
            <Link
              href="/"
              className="rounded-md border border-gray-300 px-4 py-2 text-sm font-medium hover:bg-gray-50"
            >
              Ir al inicio
            </Link>
          </div>
        </div>
      </body>
    </html>
  );
}
