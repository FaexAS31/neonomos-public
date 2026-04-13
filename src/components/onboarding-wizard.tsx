"use client";

import { useState, useCallback } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Loader2, ArrowRight, Check, SkipForward } from "lucide-react";
import {
  PRACTICE_AREAS,
  PRACTICE_AREA_LABELS,
  type PracticeArea,
} from "@/lib/practice-areas";
import { useExpedienteContext } from "@/contexts/expediente-context";

interface OnboardingWizardProps {
  open: boolean;
  onClose: () => void;
  topLaws: { id: string; name: string; areas: PracticeArea[] }[];
}

export function OnboardingWizard({
  open,
  onClose,
  topLaws,
}: OnboardingWizardProps) {
  const { createCase } = useExpedienteContext();
  const [step, setStep] = useState(0);
  const [selectedAreas, setSelectedAreas] = useState<PracticeArea[]>([]);
  const [selectedLaws, setSelectedLaws] = useState<string[]>([]);
  const [caseName, setCaseName] = useState("");
  const [saving, setSaving] = useState(false);

  const toggleArea = (area: PracticeArea) => {
    setSelectedAreas((prev) =>
      prev.includes(area) ? prev.filter((a) => a !== area) : [...prev, area]
    );
  };

  const toggleLaw = (codeId: string) => {
    setSelectedLaws((prev) =>
      prev.includes(codeId)
        ? prev.filter((id) => id !== codeId)
        : [...prev, codeId]
    );
  };

  // Laws relevant to selected practice areas
  const relevantLaws =
    selectedAreas.length > 0
      ? topLaws.filter((law) =>
          law.areas.some((a) => selectedAreas.includes(a))
        )
      : topLaws;

  const markDone = () => {
    localStorage.setItem("neonomos_onboarding_done", "1");
  };

  const handleSkip = () => {
    markDone();
    onClose();
  };

  const handleFinish = useCallback(async () => {
    setSaving(true);
    try {
      // Save practice areas
      if (selectedAreas.length > 0) {
        await fetch("/api/preferences", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ practiceAreas: selectedAreas }),
        });
      }

      // Follow selected laws
      for (const codeId of selectedLaws) {
        await fetch("/api/follows", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ codeId }),
        });
      }

      // Create first case
      if (caseName.trim()) {
        await createCase(caseName.trim());
      }

      markDone();
      onClose();
    } catch {
      markDone();
      onClose();
    } finally {
      setSaving(false);
    }
  }, [selectedAreas, selectedLaws, caseName, createCase, onClose]);

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) handleSkip();
      }}
    >
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {step === 0 && "Bienvenido a Neonomos"}
            {step === 1 && "Sigue las leyes que te interesan"}
            {step === 2 && "Crea tu primer expediente"}
          </DialogTitle>
        </DialogHeader>

        {/* Step indicators */}
        <div className="flex items-center justify-center gap-2 pb-2">
          {[0, 1, 2].map((s) => (
            <div
              key={s}
              className={`h-1.5 w-8 rounded-full transition-colors ${
                s <= step ? "bg-primary" : "bg-muted"
              }`}
            />
          ))}
        </div>

        {/* Step 0: Practice areas */}
        {step === 0 && (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Selecciona tus areas de practica para personalizar tu
              experiencia.
            </p>
            <div className="flex flex-wrap gap-2">
              {PRACTICE_AREAS.map((area) => (
                <Badge
                  key={area}
                  variant={
                    selectedAreas.includes(area) ? "default" : "outline"
                  }
                  className="cursor-pointer px-3 py-1.5 text-sm"
                  onClick={() => toggleArea(area)}
                >
                  {selectedAreas.includes(area) && (
                    <Check className="mr-1 h-3 w-3" />
                  )}
                  {PRACTICE_AREA_LABELS[area]}
                </Badge>
              ))}
            </div>
            <div className="flex justify-between">
              <Button
                variant="ghost"
                size="sm"
                className="gap-1 text-muted-foreground"
                onClick={handleSkip}
              >
                <SkipForward className="h-3.5 w-3.5" />
                Omitir
              </Button>
              <Button onClick={() => setStep(1)} className="gap-1.5">
                Siguiente
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        )}

        {/* Step 1: Follow laws */}
        {step === 1 && (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Recibe alertas cuando estas leyes sean reformadas.
            </p>
            <div className="max-h-[40vh] space-y-1.5 overflow-y-auto rounded-md border p-2">
              {relevantLaws.map((law) => (
                <button
                  key={law.id}
                  className={`w-full rounded-md border px-3 py-2 text-left text-sm transition-colors ${
                    selectedLaws.includes(law.id)
                      ? "border-primary bg-primary/5"
                      : "hover:bg-accent"
                  }`}
                  onClick={() => toggleLaw(law.id)}
                >
                  <div className="flex items-center gap-2">
                    {selectedLaws.includes(law.id) && (
                      <Check className="h-3.5 w-3.5 shrink-0 text-primary" />
                    )}
                    <span className="truncate">{law.name}</span>
                  </div>
                </button>
              ))}
            </div>
            {selectedLaws.length > 0 && (
              <p className="text-xs text-muted-foreground">
                {selectedLaws.length} ley
                {selectedLaws.length !== 1 ? "es" : ""} seleccionada
                {selectedLaws.length !== 1 ? "s" : ""}
              </p>
            )}
            <div className="flex justify-between">
              <Button variant="outline" onClick={() => setStep(0)}>
                Atras
              </Button>
              <Button onClick={() => setStep(2)} className="gap-1.5">
                Siguiente
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        )}

        {/* Step 2: Create first case */}
        {step === 2 && (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Un expediente te permite guardar articulos, notas y argumentos
              organizados por caso.
            </p>
            <Input
              placeholder="Ej: Juicio de amparo — Garcia vs. IMSS"
              value={caseName}
              onChange={(e) => setCaseName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && caseName.trim()) handleFinish();
              }}
              autoFocus
            />
            <div className="flex justify-between">
              <Button variant="outline" onClick={() => setStep(1)}>
                Atras
              </Button>
              <Button
                onClick={handleFinish}
                disabled={saving}
                className="gap-1.5"
              >
                {saving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Check className="h-4 w-4" />
                )}
                {saving ? "Guardando..." : "Comenzar"}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
