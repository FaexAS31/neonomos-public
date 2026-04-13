import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Cambios Legislativos",
};

export default function CambiosLayout({ children }: { children: React.ReactNode }) {
  return children;
}
