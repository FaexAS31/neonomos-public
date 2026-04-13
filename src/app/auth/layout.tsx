import type { Metadata } from "next";
import Link from "next/link";
import {
  Scale,
  BookOpen,
  Search,
  FolderOpen,
  History,
  Check,
} from "lucide-react";

export const metadata: Metadata = {
  title: "Autenticacion",
  robots: { index: false, follow: false },
};

const features = [
  { icon: BookOpen, text: "481 leyes estatales y federales indexadas" },
  { icon: Search, text: "Busqueda por concepto juridico" },
  { icon: FolderOpen, text: "Expedientes con notas y articulos guardados" },
  { icon: History, text: "Historial de reformas con decreto y vigencia" },
];

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div id="main-content" className="flex min-h-screen">
      {/* Left panel — info */}
      <div className="hidden lg:flex lg:w-1/2 flex-col items-center justify-center bg-primary/[3%] border-r p-10">
        <div className="w-full max-w-md space-y-10">
          <Link href="/" className="flex items-center gap-2">
            <Scale className="h-6 w-6 text-primary" />
            <span className="text-lg font-bold">Neonomos</span>
          </Link>

          <div className="space-y-3">
            <h1 className="text-3xl font-bold tracking-tight">
              Tu espacio de
              <br />
              <span className="text-primary">trabajo legal</span>
            </h1>
            <p className="text-muted-foreground">
              Consulta, busca y organiza la legislacion de Baja California y
              federal. Todo en un solo lugar para tu practica diaria.
            </p>
          </div>

          <ul className="space-y-3">
            {features.map((f) => (
              <li key={f.text} className="flex items-center gap-3">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10">
                  <f.icon className="h-4 w-4 text-primary" />
                </div>
                <span className="text-sm">{f.text}</span>
              </li>
            ))}
          </ul>

          <div className="space-y-3">
            <div className="flex items-center gap-4 text-sm text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <Check className="h-3.5 w-3.5 text-primary" />
                14 dias gratis
              </span>
              <span className="flex items-center gap-1.5">
                <Check className="h-3.5 w-3.5 text-primary" />
                Sin tarjeta
              </span>
              <span className="flex items-center gap-1.5">
                <Check className="h-3.5 w-3.5 text-primary" />
                Cancela cuando quieras
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              Exclusivo para legislacion de Baja California y federal de Mexico.
            </p>
          </div>
        </div>
      </div>

      {/* Right panel — form */}
      <div className="flex w-full lg:w-1/2 flex-col items-center justify-center bg-background px-6 py-12">
        {/* Mobile logo */}
        <Link href="/" className="mb-8 flex items-center gap-2 lg:hidden">
          <Scale className="h-6 w-6 text-primary" />
          <span className="text-lg font-bold">Neonomos</span>
        </Link>
        <div className="w-full max-w-md">{children}</div>
      </div>
    </div>
  );
}
