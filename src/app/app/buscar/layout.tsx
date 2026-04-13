import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Búsqueda",
};

export default function BuscarLayout({ children }: { children: React.ReactNode }) {
  return children;
}
