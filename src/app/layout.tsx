import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { TooltipProvider } from "@/components/ui/tooltip";
import { SessionProvider } from "@/components/providers/session-provider";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#6b21a8",
};

export const metadata: Metadata = {
  title: "Neonomos — Espacio de trabajo legal para abogados de B.C.",
  description:
    "Espacio de trabajo para abogados de Baja California. Consulta, busca, anota y organiza 481 leyes estatales y federales con historial de reformas.",
  keywords: [
    "legislación",
    "baja california",
    "abogado",
    "derecho",
    "artículos",
    "reformas",
    "leyes federales",
    "códigos",
  ],
  metadataBase: new URL("https://neonomos.mx"),
  alternates: {
    canonical: "/",
  },
  openGraph: {
    title: "Neonomos — Espacio de trabajo legal",
    description:
      "Consulta, busca y organiza la legislacion de Baja California y federal. Historial de reformas y expedientes para abogados litigantes.",
    type: "website",
    locale: "es_MX",
    siteName: "Neonomos",
    url: "https://neonomos.mx",
    images: [
      {
        url: "/opengraph-image",
        width: 1200,
        height: 630,
        alt: "Neonomos — Espacio de trabajo legal",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Neonomos — Espacio de trabajo legal",
    description:
      "Consulta, busca y organiza leyes de B.C. y federales. Reformas, expedientes y notas para litigantes.",
    images: ["/opengraph-image"],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es" dir="ltr">
      <head>
        <link rel="preconnect" href="https://js.stripe.com" />
        <link rel="dns-prefetch" href="https://js.stripe.com" />
      </head>
      <body className={`${inter.variable} font-sans antialiased`}>
        <a
          href="#main-content"
          className="fixed left-0 top-0 z-[100] -translate-y-full bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-transform focus:translate-y-0"
        >
          Saltar al contenido principal
        </a>
        <SessionProvider>
          <TooltipProvider>{children}</TooltipProvider>
        </SessionProvider>
      </body>
    </html>
  );
}
