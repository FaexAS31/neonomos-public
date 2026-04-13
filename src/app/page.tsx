import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Search,
  GitBranch,
  History,
  BookOpen,
  Scale,
  Shield,
  ArrowRight,
  Check,
  Database,
  FileCheck,
  Landmark,
  Gavel,
  FolderOpen,
  Highlighter,
} from "lucide-react";
import { ScrollToButton } from "@/components/scroll-to-button";

const features = [
  {
    icon: Search,
    title: "Busca por idea, no por palabra",
    description:
      "Escribe lo que necesitas con tus propias palabras. La plataforma entiende conceptos juridicos y te lleva al articulo correcto.",
    tag: "Busqueda inteligente",
  },
  {
    icon: FolderOpen,
    title: "Expedientes para cada caso",
    description:
      "Agrupa los articulos que necesitas por caso o cliente. Todo queda organizado en un solo lugar.",
    tag: "Espacio de trabajo",
  },
  {
    icon: Highlighter,
    title: "Notas y resaltados en la ley",
    description:
      "Subraya parrafos, anota observaciones y consultalo despues. Como escribir en el margen del codigo, pero sin perder nada.",
    tag: "Anotaciones",
  },
  {
    icon: History,
    title: "Historial de cada articulo",
    description:
      "Consulta versiones anteriores de cualquier articulo. Compara que cambio, cuando y por cual decreto.",
    tag: "Reformas",
  },
  {
    icon: GitBranch,
    title: "Articulos relacionados",
    description:
      "Ve que otros articulos cita cada ley y cuales la citan a ella. Entiende el contexto sin saltar entre documentos.",
    tag: "Referencias",
  },
  {
    icon: BookOpen,
    title: "Navegacion por estructura",
    description:
      "Explora cada ley por libro, titulo y capitulo. Llega al articulo exacto sin depender del buscador.",
    tag: "Jerarquia completa",
  },
];

const federalCodes = [
  { name: "Codigo Penal Federal", icon: Gavel },
  { name: "Codigo Civil Federal", icon: BookOpen },
  { name: "Codigo Nal. de Proc. Penales", icon: Gavel },
  { name: "Codigo Nal. de Proc. Civiles y Familiares", icon: BookOpen },
  { name: "Codigo de Comercio", icon: Landmark },
  { name: "Codigo Fiscal de la Federacion", icon: Landmark },
];

const stats = [
  { value: "481", label: "Leyes disponibles" },
  { value: "164", label: "Estatales de B.C." },
  { value: "317", label: "Federales" },
  { value: "310K+", label: "Tesis de jurisprudencia" },
];

const trustItems = [
  {
    icon: Database,
    title: "Directo del gobierno",
    description:
      "Todo se obtiene de congresobc.gob.mx y diputados.gob.mx. Sin intermediarios.",
  },
  {
    icon: FileCheck,
    title: "Fuentes oficiales verificadas",
    description:
      "Cada ley se obtiene directamente de los sitios del Congreso de B.C. y la Camara de Diputados, sin intermediarios.",
  },
  {
    icon: Shield,
    title: "Historial de cambios",
    description:
      "Cuando detectamos una reforma, guardamos la version anterior para que puedas comparar que cambio.",
  },
];

const websiteJsonLd = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: "Neonomos",
  url: "https://neonomos.com.mx",
  potentialAction: {
    "@type": "SearchAction",
    target: {
      "@type": "EntryPoint",
      urlTemplate: "https://neonomos.com.mx/app/buscar?q={search_term_string}",
    },
    "query-input": "required name=search_term_string",
  },
};

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "Neonomos",
  applicationCategory: "LegalService",
  operatingSystem: "Web",
  description:
    "Espacio de trabajo para abogados litigantes. 481 leyes de B.C. y federales, 310K+ tesis de jurisprudencia, explicaciones de articulos, constructor de argumentos y alertas de reforma.",
  offers: {
    "@type": "Offer",
    price: "300",
    priceCurrency: "MXN",
    description: "Plan Profesional, acceso completo",
  },
  publisher: {
    "@type": "Organization",
    name: "Neonomos",
    url: "https://neonomos.com.mx",
  },
};

export default function Home() {
  return (
    <main id="main-content" className="relative flex min-h-screen flex-col overflow-x-hidden">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(websiteJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      {/* ══════ Global animated background ══════ */}
      <div className="pointer-events-none fixed inset-0 z-0">
        {/* Large drifting color orbs */}
        <div className="bg-orb-1 absolute -left-48 -top-48 h-[700px] w-[700px] rounded-full bg-primary/[0.07] blur-[140px]" />
        <div className="bg-orb-2 absolute -right-40 top-[10%] h-[600px] w-[600px] rounded-full bg-[oklch(0.55_0.15_290)] opacity-[0.06] blur-[120px]" />
        <div className="bg-orb-3 absolute bottom-[5%] left-[10%] h-[600px] w-[600px] rounded-full bg-primary/[0.05] blur-[130px]" />
        <div className="bg-orb-4 absolute right-[3%] top-[50%] h-[500px] w-[500px] rounded-full bg-[oklch(0.50_0.12_300)] opacity-[0.05] blur-[110px]" />

        {/* Slow-spinning ring constellations */}
        <div className="bg-spin absolute left-[6%] top-[12%] h-[280px] w-[280px]">
          <div className="absolute inset-0 rounded-full border border-primary/[0.07]" />
          <div className="absolute inset-6 rounded-full border border-dashed border-primary/[0.05]" />
          <div className="absolute left-1/2 top-0 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary/20 shadow-[0_0_12px_4px_oklch(0.42_0.16_265_/_0.15)]" />
        </div>

        <div className="bg-spin-reverse absolute right-[8%] top-[55%] h-[220px] w-[220px]">
          <div className="absolute inset-0 rounded-full border border-primary/[0.06]" />
          <div className="absolute inset-8 rounded-full border border-dotted border-primary/[0.04]" />
          <div className="absolute bottom-0 left-1/2 h-2.5 w-2.5 -translate-x-1/2 translate-y-1/2 rounded-full bg-primary/15 shadow-[0_0_10px_3px_oklch(0.42_0.16_265_/_0.12)]" />
        </div>

        {/* Floating geometric shapes */}
        <div className="bg-float-1 absolute left-[18%] top-[30%] h-24 w-24 rounded-2xl border border-primary/[0.08] bg-gradient-to-br from-primary/[0.03] to-transparent backdrop-blur-[2px]" />
        <div className="bg-float-2 absolute right-[14%] top-[18%] h-32 w-32 rounded-3xl border border-primary/[0.06] bg-gradient-to-tl from-primary/[0.04] to-transparent" />
        <div className="bg-float-3 absolute left-[35%] bottom-[18%] h-20 w-20 rotate-12 rounded-xl border border-primary/[0.07] bg-primary/[0.02]" />
        <div className="bg-float-4 absolute right-[30%] top-[40%] h-16 w-16 rotate-45 rounded-lg border border-primary/[0.06] bg-gradient-to-br from-primary/[0.03] to-transparent" />

        {/* Large decorative rings — breathing */}
        <div className="bg-breathe absolute left-[50%] top-[20%] h-[400px] w-[400px] -translate-x-1/2 rounded-full border border-primary/[0.05]" />
        <div className="bg-breathe-delayed absolute left-[50%] top-[20%] h-[500px] w-[500px] -translate-x-1/2 rounded-full border border-dashed border-primary/[0.03]" />

        {/* Scattered accent circles with glow */}
        <div className="bg-float-1 absolute left-[5%] top-[65%] h-4 w-4 rounded-full bg-primary/20 shadow-[0_0_20px_8px_oklch(0.42_0.16_265_/_0.12)]" />
        <div className="bg-float-2 absolute right-[10%] top-[35%] h-3 w-3 rounded-full bg-[oklch(0.55_0.15_290)]/25 shadow-[0_0_16px_6px_oklch(0.55_0.15_290_/_0.10)]" />
        <div className="bg-float-3 absolute left-[45%] top-[75%] h-5 w-5 rounded-full bg-primary/15 shadow-[0_0_24px_8px_oklch(0.42_0.16_265_/_0.08)]" />
        <div className="bg-float-4 absolute right-[40%] bottom-[8%] h-3.5 w-3.5 rounded-full bg-[oklch(0.50_0.12_300)]/20 shadow-[0_0_16px_6px_oklch(0.50_0.12_300_/_0.08)]" />
        <div className="bg-float-1 absolute left-[70%] top-[10%] h-3 w-3 rounded-full bg-primary/25 shadow-[0_0_14px_5px_oklch(0.42_0.16_265_/_0.12)]" />

        {/* Diamond shapes */}
        <div className="bg-float-3 absolute left-[12%] bottom-[30%] h-14 w-14 rotate-45 rounded-md border border-primary/[0.08] bg-primary/[0.02]" />
        <div className="bg-float-1 absolute right-[5%] top-[75%] h-10 w-10 rotate-45 rounded-sm border border-primary/[0.06] bg-gradient-to-t from-primary/[0.03] to-transparent" />
      </div>

      {/* ══════ Page content (z-10, above background) ══════ */}
      <div className="relative z-10 flex min-h-screen flex-col">

        {/* Header */}
        <header className="sticky top-0 z-50 border-b border-border/50 bg-background/70 backdrop-blur-lg">
          <nav
            aria-label="Navegacion principal"
            className="mx-auto flex max-w-6xl items-center justify-between px-6 py-3"
          >
            <Link href="/" className="flex items-center gap-2">
              <Scale className="h-6 w-6 text-primary" aria-hidden="true" />
              <span className="text-lg font-bold">Neonomos</span>
            </Link>
            <div className="flex items-center gap-2 sm:gap-3">
              <Button variant="ghost" size="sm" asChild>
                <Link href="/auth/login">Iniciar Sesion</Link>
              </Button>
              <Button size="sm" asChild>
                <Link href="/auth/register">Comenzar Gratis</Link>
              </Button>
            </div>
          </nav>
        </header>

        {/* Hero */}
        <section className="relative flex min-h-[88vh] items-center">
          {/* Extra hero glow — centered, stronger */}
          <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
            <div className="bg-glow h-[600px] w-[900px] rounded-full bg-primary/[0.10] blur-[180px]" />
          </div>

          <div className="relative mx-auto w-full max-w-6xl px-6 py-24 lg:py-32">
            <div className="mx-auto max-w-3xl text-center animate-fade-in">
              <div className="mb-8 inline-flex items-center gap-2 rounded-full border border-primary/15 bg-primary/[0.04] px-4 py-1.5 text-sm text-muted-foreground backdrop-blur-sm">
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary/50" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-primary" />
                </span>
                Para abogados de Baja California
              </div>

              <h1 className="text-balance text-4xl font-bold tracking-tight sm:text-6xl lg:text-7xl">
                Tu escritorio
                <br />
                <span className="bg-gradient-to-r from-primary via-[oklch(0.50_0.20_280)] to-[oklch(0.55_0.15_300)] bg-clip-text text-transparent">
                  sobre la ley
                </span>
              </h1>

              <p className="mx-auto mt-8 max-w-xl text-lg leading-relaxed text-muted-foreground sm:text-xl">
                481 leyes, 310,000+ tesis de jurisprudencia, explicaciones
                y constructor de argumentos en un solo lugar.
              </p>

              <div className="mt-12 flex flex-col items-center gap-4 sm:flex-row sm:justify-center">
                <Button
                  size="lg"
                  className="h-13 gap-2 rounded-xl px-10 text-base shadow-lg shadow-primary/20"
                  asChild
                >
                  <Link href="/auth/register">
                    Probar 14 dias gratis
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
                <ScrollToButton target="funcionalidades" />
              </div>

              <p className="mt-6 text-sm text-muted-foreground/60">
                Sin tarjeta de credito. Cancela cuando quieras.
              </p>
            </div>

            {/* Stats */}
            <div className="mx-auto mt-20 grid max-w-2xl grid-cols-2 gap-px overflow-hidden rounded-2xl border border-primary/10 bg-primary/[0.03] shadow-sm backdrop-blur-sm sm:grid-cols-4">
              {stats.map((stat) => (
                <div
                  key={stat.label}
                  className="flex flex-col items-center gap-1 bg-background/60 px-4 py-6 backdrop-blur-sm"
                >
                  <span className="text-2xl font-bold text-primary sm:text-3xl">
                    {stat.value}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {stat.label}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Codes coverage */}
        <section aria-label="Cobertura legislativa">
          <div className="mx-auto max-w-6xl px-6 py-16 lg:py-20">
            <div className="mx-auto max-w-2xl text-center">
              <h2 className="text-2xl font-bold tracking-tight">
                Codigos federales incluidos
              </h2>
              <p className="mt-2 text-sm text-muted-foreground">
                Ademas de 164 leyes estatales de B.C., 317 leyes federales y 310,000+ tesis SJF
              </p>
            </div>

            <div className="mx-auto mt-10 grid max-w-4xl gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {federalCodes.map((code) => (
                <div
                  key={code.name}
                  className="flex items-center gap-3 rounded-lg border border-primary/10 bg-background/60 px-4 py-3 backdrop-blur-sm transition-colors hover:border-primary/25 hover:bg-background/80"
                >
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary/10">
                    <code.icon className="h-4 w-4 text-primary" />
                  </div>
                  <span className="text-sm font-medium leading-tight">
                    {code.name}
                  </span>
                </div>
              ))}
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-center gap-4">
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <div className="h-1.5 w-1.5 rounded-full bg-primary" />
                164 leyes estatales de B.C.
              </div>
              <div className="h-3 w-px bg-border" />
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <div className="h-1.5 w-1.5 rounded-full bg-primary/60" />
                317 leyes federales
              </div>
              <div className="h-3 w-px bg-border" />
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <div className="h-1.5 w-1.5 rounded-full bg-primary/30" />
                Actualizacion continua
              </div>
            </div>
          </div>
        </section>

        {/* Features */}
        <section id="funcionalidades" className="py-20 lg:py-28">
          <div className="mx-auto max-w-6xl px-6">
            <div className="mx-auto max-w-2xl text-center">
              <Badge variant="outline" className="mb-4 border-primary/20 bg-primary/[0.04]">
                Funcionalidades
              </Badge>
              <h2 className="text-3xl font-bold tracking-tight">
                Todo lo que necesitas para trabajar con leyes
              </h2>
              <p className="mt-4 text-muted-foreground">
                Un espacio pensado para el dia a dia del litigante, no para
                informaticos.
              </p>
            </div>

            <div className="mt-16 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {features.map((feature, i) => (
                <Card
                  key={feature.title}
                  className="group relative overflow-hidden border-primary/10 bg-background/60 backdrop-blur-sm transition-all hover:border-primary/25 hover:bg-background/80 hover:shadow-lg hover:shadow-primary/[0.06]"
                >
                  <div className="absolute right-0 top-0 h-24 w-24 translate-x-8 -translate-y-8 rounded-full bg-primary/[0.04] transition-transform group-hover:scale-[2]" />
                  <CardHeader className="relative">
                    <div className="mb-3 flex items-center gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 ring-1 ring-primary/15">
                        <feature.icon className="h-5 w-5 text-primary" />
                      </div>
                      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary/[0.06] text-[10px] font-bold text-primary/60">
                        {i + 1}
                      </span>
                    </div>
                    <CardTitle className="text-base">{feature.title}</CardTitle>
                  </CardHeader>
                  <CardContent className="relative">
                    <p className="text-sm leading-relaxed text-muted-foreground">
                      {feature.description}
                    </p>
                    <div className="mt-3">
                      <Badge
                        variant="secondary"
                        className="border-primary/10 bg-primary/[0.05] text-[10px] font-normal text-primary/70"
                      >
                        {feature.tag}
                      </Badge>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        </section>

        {/* Value prop + Pricing */}
        <section className="py-20 lg:py-28">
          <div className="mx-auto max-w-6xl px-6">
            <div className="grid items-center gap-16 lg:grid-cols-2">
              <div>
                <Badge variant="outline" className="mb-4 border-primary/20 bg-primary/[0.04]">
                  Por que Neonomos
                </Badge>
                <h2 className="text-3xl font-bold tracking-tight">
                  La ley cambia. Tu informacion no deberia quedarse atras.
                </h2>
                <p className="mt-4 leading-relaxed text-muted-foreground">
                  Cada vez que se publica una reforma, el texto que consultaste
                  ayer puede estar desactualizado. Neonomos guarda cada version
                  para que puedas comparar que cambio y trabajar siempre con
                  la version correcta.
                </p>
                <ul className="mt-8 space-y-4">
                  {[
                    "Consulta la version vigente o cualquier version anterior",
                    "Enterate por email cuando una ley que sigues cambia",
                    "Consulta explicaciones de cualquier articulo",
                    "Construye argumentos con fundamento legal y jurisprudencial",
                    "Guarda todo en expedientes con notas, conexiones y exportacion PDF",
                  ].map((item) => (
                    <li key={item} className="flex items-start gap-3">
                      <div className="mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/10">
                        <Check className="h-3 w-3 text-primary" />
                      </div>
                      <span className="text-sm leading-relaxed">{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="relative">
                <div className="absolute -inset-6 rounded-3xl bg-gradient-to-br from-primary/[0.08] via-transparent to-[oklch(0.55_0.15_300_/_0.06)] blur-2xl" />
                <Card className="relative border-2 border-primary/20 bg-background/80 shadow-xl shadow-primary/[0.06] backdrop-blur-sm">
                  <CardHeader className="pb-4 text-center">
                    <Badge variant="secondary" className="mx-auto mb-2 w-fit bg-primary/[0.06]">
                      Un solo plan
                    </Badge>
                    <CardTitle className="text-2xl">Plan Profesional</CardTitle>
                    <div className="mt-4 flex items-baseline justify-center gap-1">
                      <span className="text-5xl font-bold tracking-tight">$300</span>
                      <span className="text-lg text-muted-foreground"> MXN/mes</span>
                    </div>
                    <CardDescription className="mt-2">
                      Acceso completo, sin limites
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-5">
                    <div className="h-px bg-border" />
                    <ul className="space-y-3">
                      {[
                        "481 leyes estatales y federales",
                        "310,000+ tesis de jurisprudencia",
                        "Explicaciones de cada articulo",
                        "Constructor de argumentos juridicos",
                        "Alertas de reforma por email",
                        "Expedientes, notas y resaltados",
                      ].map((item) => (
                        <li key={item} className="flex items-center gap-2.5 text-sm">
                          <Check className="h-4 w-4 shrink-0 text-primary" />
                          {item}
                        </li>
                      ))}
                    </ul>
                    <Button className="w-full shadow-lg shadow-primary/20" size="lg" asChild>
                      <Link href="/auth/register">Probar 14 dias gratis</Link>
                    </Button>
                    <p className="text-center text-xs text-muted-foreground">
                      Sin tarjeta. Cancela cuando quieras.
                    </p>
                  </CardContent>
                </Card>
              </div>
            </div>
          </div>
        </section>

        {/* Trust */}
        <section className="py-20 lg:py-24" aria-label="Confianza y datos">
          <div className="mx-auto max-w-6xl px-6">
            <div className="mx-auto max-w-2xl text-center">
              <Badge variant="outline" className="mb-4 border-primary/20 bg-primary/[0.04]">
                Confianza
              </Badge>
              <h2 className="text-2xl font-bold tracking-tight">
                Informacion que puedes citar
              </h2>
              <p className="mt-2 text-sm text-muted-foreground">
                Todo viene de fuentes oficiales del gobierno. Sin intermediarios, sin reinterpretaciones.
              </p>
            </div>
            <div className="mt-12 grid gap-6 sm:grid-cols-3">
              {trustItems.map((item) => (
                <div
                  key={item.title}
                  className="group flex flex-col items-center gap-4 rounded-xl border border-primary/10 bg-background/60 px-6 py-8 text-center backdrop-blur-sm transition-all hover:border-primary/20 hover:bg-background/80"
                >
                  <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 ring-1 ring-primary/15 transition-colors group-hover:bg-primary/15">
                    <item.icon className="h-5 w-5 text-primary" />
                  </div>
                  <h3 className="font-semibold">{item.title}</h3>
                  <p className="text-sm leading-relaxed text-muted-foreground">
                    {item.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* CTA final */}
        <section className="relative py-24">
          {/* Extra glow for CTA */}
          <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
            <div className="bg-glow h-[350px] w-[600px] rounded-full bg-primary/[0.07] blur-[130px]" />
          </div>
          <div className="relative mx-auto max-w-6xl px-6 text-center">
            <h2 className="text-3xl font-bold tracking-tight">
              Pruebalo con tus propios casos
            </h2>
            <p className="mx-auto mt-4 max-w-lg text-muted-foreground">
              14 dias gratis. Sin tarjeta de credito. Cancela cuando quieras.
            </p>
            <div className="mt-8 flex flex-col items-center gap-3 sm:flex-row sm:justify-center">
              <Button size="lg" className="gap-2 rounded-xl px-8 shadow-lg shadow-primary/20" asChild>
                <Link href="/auth/register">
                  Crear Cuenta Gratis
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
              <Button size="lg" variant="ghost" asChild>
                <Link href="/auth/login">Ya tengo cuenta</Link>
              </Button>
            </div>
          </div>
        </section>

        {/* Footer */}
        <footer className="border-t border-border/50 bg-background/50 px-6 py-8 backdrop-blur-sm">
          <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 sm:flex-row">
            <div className="flex items-center gap-2">
              <Scale className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              <p className="text-sm text-muted-foreground">
                &copy; {new Date().getFullYear()} Neonomos. Todos los derechos
                reservados.
              </p>
            </div>
            <nav aria-label="Enlaces legales" className="flex gap-6">
              <Link
                href="/privacidad"
                className="text-sm text-muted-foreground transition-colors hover:text-foreground"
              >
                Aviso de Privacidad
              </Link>
              <Link
                href="/terminos"
                className="text-sm text-muted-foreground transition-colors hover:text-foreground"
              >
                Terminos de Servicio
              </Link>
            </nav>
          </div>
        </footer>
      </div>
    </main>
  );
}
