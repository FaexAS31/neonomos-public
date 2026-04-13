"use client";

import { Component } from "react";
import type { ReactNode, ErrorInfo } from "react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
}

interface State {
  hasError: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[ErrorBoundary]", error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) return this.props.fallback;

      return (
        <Card className="mx-auto my-8 w-full max-w-md">
          <CardHeader className="text-center">
            <CardTitle>Algo salió mal</CardTitle>
            <CardDescription>
              Ocurrió un error inesperado en este componente.
            </CardDescription>
          </CardHeader>
          <CardContent className="text-center text-sm text-muted-foreground">
            Si el problema persiste, intenta recargar la página.
          </CardContent>
          <CardFooter className="justify-center">
            <Button onClick={() => this.setState({ hasError: false })}>
              Reintentar
            </Button>
          </CardFooter>
        </Card>
      );
    }

    return this.props.children;
  }
}
