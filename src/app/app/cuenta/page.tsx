"use client";

import { useState, useEffect, useCallback } from "react";
import { useSession } from "next-auth/react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { trialDaysRemaining } from "@/lib/trial-utils";
import { AppBreadcrumb } from "@/components/app-breadcrumb";

function NotificationPreferences() {
  const [emailAlerts, setEmailAlerts] = useState(true);
  const [emailFrequency, setEmailFrequency] = useState("immediate");
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    fetch("/api/preferences")
      .then((res) => res.json())
      .then((data) => {
        if (typeof data.emailAlerts === "boolean") setEmailAlerts(data.emailAlerts);
        if (data.emailFrequency) setEmailFrequency(data.emailFrequency);
        setLoaded(true);
      })
      .catch(() => setLoaded(true));
  }, []);

  const save = useCallback(
    (updates: { emailAlerts?: boolean; emailFrequency?: string }) => {
      fetch("/api/preferences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updates),
      });
    },
    []
  );

  if (!loaded) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Notificaciones</CardTitle>
        <CardDescription>
          Configuracion de alertas de reformas
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium">Recibir alertas por email</span>
          <button
            type="button"
            role="switch"
            aria-checked={emailAlerts}
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
              emailAlerts ? "bg-primary" : "bg-muted"
            }`}
            onClick={() => {
              const next = !emailAlerts;
              setEmailAlerts(next);
              save({ emailAlerts: next });
            }}
          >
            <span
              className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-background shadow-sm transition-transform ${
                emailAlerts ? "translate-x-5" : "translate-x-0"
              }`}
            />
          </button>
        </div>

        <div className="flex items-center justify-between">
          <span className="text-sm font-medium">Frecuencia</span>
          <select
            value={emailFrequency}
            onChange={(e) => {
              setEmailFrequency(e.target.value);
              save({ emailFrequency: e.target.value });
            }}
            className="rounded-md border bg-background px-2 py-1 text-sm"
          >
            <option value="immediate">Inmediato</option>
            <option value="daily_digest">Resumen diario</option>
            <option value="weekly_digest">Resumen semanal</option>
          </select>
        </div>
      </CardContent>
    </Card>
  );
}

export default function CuentaPage() {
  const { data: session } = useSession();
  const [loading, setLoading] = useState(false);

  if (!session?.user) {
    return null;
  }

  const { email, subscriptionStatus, trialEndsAt } = session.user;
  const days = trialDaysRemaining(trialEndsAt);

  async function handleSubscribe() {
    setLoading(true);
    try {
      const res = await fetch("/api/stripe/checkout", { method: "POST" });
      const data = await res.json();
      if (data.url) {
        window.location.href = data.url;
      }
    } catch {
      setLoading(false);
    }
  }

  async function handleManageSubscription() {
    setLoading(true);
    try {
      const res = await fetch("/api/stripe/portal", { method: "POST" });
      const data = await res.json();
      if (data.url) {
        window.location.href = data.url;
      }
    } catch {
      setLoading(false);
    }
  }

  const statusLabels: Record<string, string> = {
    trialing: "Periodo de prueba",
    active: "Activa",
    past_due: "Pago pendiente",
    canceled: "Cancelada",
    expired: "Expirada",
  };

  const statusVariants: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
    trialing: "secondary",
    active: "default",
    past_due: "destructive",
    canceled: "destructive",
    expired: "destructive",
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <AppBreadcrumb segments={[{ label: "Mi Cuenta" }]} />
      <h1 className="text-2xl font-bold">Mi Cuenta</h1>

      <Card>
        <CardHeader>
          <CardTitle>Información de la cuenta</CardTitle>
          <CardDescription>{email}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">Estado de suscripción</span>
            <Badge variant={statusVariants[subscriptionStatus] || "secondary"}>
              {statusLabels[subscriptionStatus] || subscriptionStatus}
            </Badge>
          </div>

          {subscriptionStatus === "trialing" && (
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium">Días restantes de prueba</span>
              <span className="text-sm text-muted-foreground">
                {days > 0 ? `${days} día${days !== 1 ? "s" : ""}` : "Expirada"}
              </span>
            </div>
          )}
        </CardContent>
        <CardFooter>
          {subscriptionStatus !== "active" ? (
            <Button onClick={handleSubscribe} disabled={loading}>
              {loading ? "Redirigiendo..." : "Suscribirse — $300 MXN/mes"}
            </Button>
          ) : (
            <div className="flex flex-col gap-2">
              <Button
                variant="outline"
                onClick={handleManageSubscription}
                disabled={loading}
              >
                {loading ? "Redirigiendo..." : "Administrar suscripcion"}
              </Button>
              <p className="text-xs text-muted-foreground">
                Puedes cambiar tu metodo de pago o cancelar desde el portal de
                pagos.
              </p>
            </div>
          )}
        </CardFooter>
      </Card>

      <NotificationPreferences />
    </div>
  );
}
