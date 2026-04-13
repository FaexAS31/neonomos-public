/**
 * Practice area classification for Mexican legal codes.
 * Classifies laws by keyword matching on the law name.
 */

export type PracticeArea =
  | "penal"
  | "civil"
  | "familiar"
  | "mercantil"
  | "laboral"
  | "administrativo"
  | "constitucional"
  | "fiscal"
  | "ambiental"
  | "electoral"
  | "agrario";

export const PRACTICE_AREA_LABELS: Record<PracticeArea, string> = {
  penal: "Penal",
  civil: "Civil",
  familiar: "Familiar",
  mercantil: "Mercantil",
  laboral: "Laboral",
  administrativo: "Administrativo",
  constitucional: "Constitucional",
  fiscal: "Fiscal",
  ambiental: "Ambiental",
  electoral: "Electoral",
  agrario: "Agrario",
};

export const PRACTICE_AREAS: PracticeArea[] = Object.keys(
  PRACTICE_AREA_LABELS
) as PracticeArea[];

// Each area has keyword patterns tested against the normalized (lowercased) law name.
// Patterns are RegExp source strings — matched with case-insensitive flag.
const AREA_PATTERNS: Record<PracticeArea, RegExp[]> = {
  penal: [/penal/, /delito/, /victima/, /secuestro/, /ejecucion penal/],
  civil: [/civil/, /notari/, /propiedad/, /arrendamiento/],
  familiar: [
    /familia/,
    /adopcion/,
    /menores/,
    /violencia.*mujer/,
    /matrimonio/,
  ],
  mercantil: [/comercio/, /mercantil/, /sociedad/, /bancari/, /seguro/],
  laboral: [/trabajo/, /laboral/, /sindicat/, /trabajador/],
  administrativo: [
    /administracion/,
    /transparencia/,
    /gobierno/,
    /municipio/,
    /presupuesto/,
  ],
  constitucional: [/constitucion/, /amparo/, /derechos humanos/],
  fiscal: [/fiscal/, /tributari/, /impuesto/, /hacienda/, /aduana/, /catastro/],
  ambiental: [/ambiental/, /ecologi/, /forestal/, /agua/, /pesca/],
  electoral: [/electoral/, /partido/, /voto/],
  agrario: [/agrari/, /ejido/],
};

/**
 * Classify a law name into zero or more practice areas.
 * Returns sorted array of matching areas.
 */
export function classifyLaw(lawName: string): PracticeArea[] {
  const normalized = lawName
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, ""); // strip accents

  const matches: PracticeArea[] = [];
  for (const [area, patterns] of Object.entries(AREA_PATTERNS) as [
    PracticeArea,
    RegExp[],
  ][]) {
    for (const pattern of patterns) {
      // Re-create regex without accents for matching
      const normalizedPattern = new RegExp(
        pattern.source
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, ""),
        "i"
      );
      if (normalizedPattern.test(normalized)) {
        matches.push(area);
        break;
      }
    }
  }
  return matches;
}

/**
 * Classify multiple laws and return a map of area → law IDs.
 */
export function classifyLaws(
  laws: { id: string; name: string }[]
): Map<PracticeArea, string[]> {
  const result = new Map<PracticeArea, string[]>();
  for (const area of PRACTICE_AREAS) {
    result.set(area, []);
  }

  for (const law of laws) {
    const areas = classifyLaw(law.name);
    for (const area of areas) {
      result.get(area)!.push(law.id);
    }
  }

  return result;
}

/**
 * Get practice areas with counts from a list of laws.
 */
export function getPracticeAreaCounts(
  laws: { id: string; name: string }[]
): { area: PracticeArea; label: string; count: number }[] {
  const classified = classifyLaws(laws);
  return PRACTICE_AREAS.map((area) => ({
    area,
    label: PRACTICE_AREA_LABELS[area],
    count: classified.get(area)?.length ?? 0,
  }));
}

/**
 * Filter law IDs by selected practice areas.
 * Returns the set of law IDs that match any of the selected areas.
 */
export function filterLawsByAreas(
  laws: { id: string; name: string }[],
  selectedAreas: PracticeArea[]
): Set<string> {
  if (selectedAreas.length === 0) return new Set(laws.map((l) => l.id));

  const classified = classifyLaws(laws);
  const result = new Set<string>();
  for (const area of selectedAreas) {
    for (const id of classified.get(area) ?? []) {
      result.add(id);
    }
  }
  return result;
}
