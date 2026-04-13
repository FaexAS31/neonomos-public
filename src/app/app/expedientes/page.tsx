"use client";

import { useState } from "react";
import Link from "next/link";
import { Briefcase, Plus, StickyNote, FileText } from "lucide-react";
import { useExpedienteContext } from "@/contexts/expediente-context";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AppBreadcrumb } from "@/components/app-breadcrumb";

export default function ExpedientesPage() {
  const { cases, loading, createCase } = useExpedienteContext();
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");

  const handleCreate = async () => {
    if (!newName.trim()) return;
    await createCase(newName.trim(), newDesc.trim() || undefined);
    setNewName("");
    setNewDesc("");
    setCreating(false);
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <AppBreadcrumb segments={[{ label: "Expedientes" }]} />
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold">Mis Expedientes</h1>
          <p className="text-sm text-muted-foreground">
            Organiza notas, artículos y conexiones por caso
          </p>
        </div>
        <Button
          onClick={() => setCreating(!creating)}
          size="sm"
          className="gap-1.5"
        >
          <Plus className="h-4 w-4" />
          Nuevo expediente
        </Button>
      </div>

      {creating && (
        <Card>
          <CardContent className="pt-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleCreate();
              }}
              className="space-y-3"
            >
              <Input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Nombre del expediente..."
                aria-label="Nombre del expediente"
                autoFocus
              />
              <Input
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="Descripción (opcional)..."
                aria-label="Descripción del expediente"
              />
              <div className="flex gap-2">
                <Button type="submit" size="sm" disabled={!newName.trim()}>
                  Crear
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setCreating(false)}
                >
                  Cancelar
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {loading && (
        <div className="grid gap-3 sm:grid-cols-2">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-lg bg-muted" />
          ))}
        </div>
      )}

      {!loading && cases.length === 0 && (
        <Card>
          <CardContent className="py-12 text-center">
            <Briefcase className="mx-auto mb-3 h-8 w-8 text-muted-foreground/50" />
            <p className="text-sm text-muted-foreground">
              No tienes expedientes activos. Crea uno para empezar a organizar
              tu trabajo.
            </p>
          </CardContent>
        </Card>
      )}

      {!loading && cases.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2">
          {cases.map((c) => (
            <Link key={c.id} href={`/app/expedientes/${c.id}`} className="block">
              <Card className="h-full transition-colors hover:border-primary/50">
                <CardHeader className="pb-2">
                  <div className="flex items-start justify-between">
                    {c.isDefault
                      ? <StickyNote className="h-5 w-5 text-muted-foreground" />
                      : <Briefcase className="h-5 w-5 text-primary" />
                    }
                    {c.isDefault ? (
                      <Badge variant="outline" className="text-xs">
                        Predeterminado
                      </Badge>
                    ) : (
                      <Badge variant="secondary" className="text-xs">
                        {c.status === "active" ? "Activo" : "Archivado"}
                      </Badge>
                    )}
                  </div>
                  <CardTitle className="text-base">{c.name}</CardTitle>
                  {c.description && (
                    <p className="text-xs text-muted-foreground">
                      {c.description}
                    </p>
                  )}
                </CardHeader>
                <CardContent className="flex gap-4 text-xs text-muted-foreground">
                  <span className="flex items-center gap-1">
                    <FileText className="h-3 w-3" />
                    {c.articleCount} arts.
                  </span>
                  <span className="flex items-center gap-1">
                    <StickyNote className="h-3 w-3" />
                    {c.noteCount} notas
                  </span>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
