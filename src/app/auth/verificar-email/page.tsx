"use client";

import { useEffect, useReducer, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Mail, CheckCircle2, XCircle, Loader2 } from "lucide-react";

type State = {
  status: "pending" | "verifying" | "success" | "error" | "expired";
  message: string;
  email: string;
  resendLoading: boolean;
  resendMessage: string;
};

type Action =
  | { type: "SET_VERIFYING" }
  | { type: "SET_SUCCESS"; message: string }
  | { type: "SET_ERROR"; message: string }
  | { type: "SET_EXPIRED"; message: string }
  | { type: "SET_EMAIL"; email: string }
  | { type: "SET_RESEND_LOADING"; loading: boolean }
  | { type: "SET_RESEND_MESSAGE"; message: string };

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case "SET_VERIFYING":
      return { ...state, status: "verifying" };
    case "SET_SUCCESS":
      return { ...state, status: "success", message: action.message };
    case "SET_ERROR":
      return { ...state, status: "error", message: action.message };
    case "SET_EXPIRED":
      return { ...state, status: "expired", message: action.message };
    case "SET_EMAIL":
      return { ...state, email: action.email };
    case "SET_RESEND_LOADING":
      return { ...state, resendLoading: action.loading };
    case "SET_RESEND_MESSAGE":
      return { ...state, resendMessage: action.message };
  }
}

function VerifyEmailContent() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token");
  const emailParam = searchParams.get("email") || "";

  const [state, dispatch] = useReducer(reducer, {
    status: token ? "verifying" : "pending",
    message: "",
    email: emailParam,
    resendLoading: false,
    resendMessage: "",
  });

  useEffect(() => {
    if (!token) return;

    async function verify() {
      dispatch({ type: "SET_VERIFYING" });
      try {
        const res = await fetch("/api/auth/verify-email", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token }),
        });
        const data = await res.json();

        if (res.ok) {
          dispatch({
            type: "SET_SUCCESS",
            message: data.message || "Correo verificado exitosamente",
          });
        } else if (res.status === 410) {
          dispatch({
            type: "SET_EXPIRED",
            message: data.error || "El token ha expirado",
          });
        } else {
          dispatch({
            type: "SET_ERROR",
            message: data.error || "Error al verificar",
          });
        }
      } catch {
        dispatch({
          type: "SET_ERROR",
          message: "Error de conexion. Intenta de nuevo.",
        });
      }
    }

    verify();
  }, [token]);

  async function handleResend() {
    if (!state.email) return;
    dispatch({ type: "SET_RESEND_LOADING", loading: true });
    dispatch({ type: "SET_RESEND_MESSAGE", message: "" });

    try {
      const res = await fetch("/api/auth/resend-verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: state.email }),
      });
      const data = await res.json();
      dispatch({
        type: "SET_RESEND_MESSAGE",
        message: data.message || "Enlace reenviado",
      });
    } catch {
      dispatch({
        type: "SET_RESEND_MESSAGE",
        message: "Error al reenviar. Intenta de nuevo.",
      });
    } finally {
      dispatch({ type: "SET_RESEND_LOADING", loading: false });
    }
  }

  // Verifying state
  if (state.status === "verifying") {
    return (
      <Card>
        <CardContent className="flex flex-col items-center gap-4 py-12">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
          <p className="text-muted-foreground">Verificando tu correo...</p>
        </CardContent>
      </Card>
    );
  }

  // Success state
  if (state.status === "success") {
    return (
      <Card>
        <CardContent className="flex flex-col items-center gap-4 py-12">
          <CheckCircle2 className="h-12 w-12 text-green-500" />
          <h2 className="text-xl font-semibold">Correo verificado</h2>
          <p className="text-muted-foreground text-center">{state.message}</p>
          <Button asChild className="mt-4">
            <Link href="/auth/login">Iniciar sesion</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  // Error state
  if (state.status === "error") {
    return (
      <Card>
        <CardContent className="flex flex-col items-center gap-4 py-12">
          <XCircle className="h-12 w-12 text-destructive" />
          <h2 className="text-xl font-semibold">Error de verificacion</h2>
          <p className="text-muted-foreground text-center">{state.message}</p>
          <Button variant="outline" asChild className="mt-4">
            <Link href="/auth/login">Ir a inicio de sesion</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  // Expired state — show resend option
  if (state.status === "expired") {
    return (
      <Card>
        <CardHeader className="text-center">
          <XCircle className="h-12 w-12 text-amber-500 mx-auto mb-2" />
          <CardTitle>Enlace expirado</CardTitle>
          <CardDescription>{state.message}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <label htmlFor="resend-email" className="text-sm font-medium">
              Correo electronico
            </label>
            <Input
              id="resend-email"
              type="email"
              value={state.email}
              onChange={(e) =>
                dispatch({ type: "SET_EMAIL", email: e.target.value })
              }
              placeholder="tu@email.com"
            />
          </div>
          {state.resendMessage && (
            <p className="text-sm text-muted-foreground text-center">
              {state.resendMessage}
            </p>
          )}
        </CardContent>
        <CardFooter className="flex flex-col gap-3">
          <Button
            onClick={handleResend}
            disabled={state.resendLoading || !state.email}
            className="w-full"
          >
            {state.resendLoading ? "Enviando..." : "Reenviar enlace"}
          </Button>
        </CardFooter>
      </Card>
    );
  }

  // Pending state — "check your email" screen after signup
  return (
    <Card>
      <CardHeader className="text-center">
        <div className="flex justify-center mb-2">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-primary/10">
            <Mail className="h-7 w-7 text-primary" />
          </div>
        </div>
        <CardTitle className="text-2xl">Revisa tu correo</CardTitle>
        <CardDescription>
          Enviamos un enlace de verificacion a{" "}
          {state.email ? (
            <span className="font-medium text-foreground">{state.email}</span>
          ) : (
            "tu correo"
          )}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground text-center">
          Haz clic en el enlace del correo para activar tu cuenta.
          Si no lo ves, revisa tu carpeta de spam.
        </p>

        <div className="border-t pt-4 space-y-3">
          <p className="text-sm text-muted-foreground text-center">
            ¿No recibiste el correo?
          </p>
          <div className="space-y-2">
            <Input
              type="email"
              value={state.email}
              onChange={(e) =>
                dispatch({ type: "SET_EMAIL", email: e.target.value })
              }
              placeholder="tu@email.com"
            />
            {state.resendMessage && (
              <p className="text-sm text-muted-foreground text-center">
                {state.resendMessage}
              </p>
            )}
            <Button
              variant="outline"
              onClick={handleResend}
              disabled={state.resendLoading || !state.email}
              className="w-full"
            >
              {state.resendLoading ? "Enviando..." : "Reenviar enlace"}
            </Button>
          </div>
        </div>
      </CardContent>
      <CardFooter className="justify-center">
        <Link
          href="/auth/login"
          className="text-sm text-muted-foreground hover:underline"
        >
          Volver a inicio de sesion
        </Link>
      </CardFooter>
    </Card>
  );
}

export default function VerificarEmailPage() {
  return (
    <Suspense
      fallback={
        <Card>
          <CardContent className="flex flex-col items-center gap-4 py-12">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
          </CardContent>
        </Card>
      }
    >
      <VerifyEmailContent />
    </Suspense>
  );
}
