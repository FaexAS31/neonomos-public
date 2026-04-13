import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { hasAccess } from "@/lib/trial-utils";

export const metadata: Metadata = {
  title: {
    template: "%s — Neonomos",
    default: "Panel — Neonomos",
  },
  robots: { index: false, follow: false },
};
import { AppHeader } from "@/components/app-header";
import { AppShell } from "@/components/app-shell";
import { PaywallScreen } from "@/components/paywall-screen";
import { ExpedienteProvider } from "@/contexts/expediente-context";
import { LegalCodesProvider } from "@/contexts/legal-codes-context";
import { SidebarProvider } from "@/contexts/sidebar-context";
import { CommandPalette } from "@/components/command-palette";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getServerSession(authOptions);

  if (!session?.user) {
    redirect("/auth/login");
  }

  const userHasAccess = hasAccess(
    session.user.subscriptionStatus,
    session.user.trialEndsAt
  );

  return (
    <LegalCodesProvider>
    <ExpedienteProvider>
    <SidebarProvider>
      <div className="flex h-screen flex-col">
        <AppHeader />
        <AppShell>{children}</AppShell>
        {!userHasAccess && <PaywallScreen />}
        <CommandPalette />
      </div>
    </SidebarProvider>
    </ExpedienteProvider>
    </LegalCodesProvider>
  );
}
