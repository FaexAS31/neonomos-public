import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Expedientes",
};

export default function ExpedientesLayout({ children }: { children: React.ReactNode }) {
  return children;
}
