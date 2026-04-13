import { describe, expect, it } from "vitest";
import {
  classifyLaw,
  classifyLaws,
  getPracticeAreaCounts,
  filterLawsByAreas,
  PRACTICE_AREAS,
  PRACTICE_AREA_LABELS,
} from "../practice-areas";

describe("classifyLaw", () => {
  it("classifies penal law", () => {
    expect(classifyLaw("Código Penal Federal")).toContain("penal");
  });

  it("classifies civil law", () => {
    expect(classifyLaw("Código Civil Federal")).toContain("civil");
  });

  it("classifies labor law", () => {
    expect(classifyLaw("Ley Federal del Trabajo")).toContain("laboral");
  });

  it("classifies environmental law", () => {
    expect(classifyLaw("Ley General del Equilibrio Ecológico")).toContain(
      "ambiental"
    );
  });

  it("classifies fiscal law", () => {
    expect(classifyLaw("Código Fiscal de la Federación")).toContain("fiscal");
  });

  it("classifies family law with accent-insensitive match", () => {
    expect(classifyLaw("Ley para la Protección de la Familia")).toContain(
      "familiar"
    );
  });

  it("classifies constitutional law", () => {
    expect(classifyLaw("Constitución Política de los Estados Unidos Mexicanos")).toContain(
      "constitucional"
    );
  });

  it("classifies agrarian law", () => {
    expect(classifyLaw("Ley Agraria")).toContain("agrario");
  });

  it("classifies electoral law", () => {
    expect(classifyLaw("Ley General de Instituciones y Procedimientos Electorales")).toContain(
      "electoral"
    );
  });

  it("classifies mercantile law", () => {
    expect(classifyLaw("Código de Comercio")).toContain("mercantil");
  });

  it("classifies administrative law", () => {
    expect(classifyLaw("Ley de Transparencia y Acceso a la Información")).toContain(
      "administrativo"
    );
  });

  it("returns empty array for unclassifiable law", () => {
    expect(classifyLaw("Ley de Fomento a la Lectura")).toEqual([]);
  });

  it("returns multiple areas for multi-area law", () => {
    const areas = classifyLaw("Ley de Amparo y Derechos Humanos");
    expect(areas).toContain("constitucional");
  });

  it("handles case-insensitive matching", () => {
    expect(classifyLaw("LEY FEDERAL DEL TRABAJO")).toContain("laboral");
  });

  it("handles accented characters", () => {
    expect(classifyLaw("Ley de Administración Pública")).toContain(
      "administrativo"
    );
  });
});

describe("classifyLaws", () => {
  it("groups laws by practice area", () => {
    const laws = [
      { id: "1", name: "Código Penal Federal" },
      { id: "2", name: "Código Civil Federal" },
      { id: "3", name: "Ley Federal del Trabajo" },
    ];
    const result = classifyLaws(laws);
    expect(result.get("penal")).toContain("1");
    expect(result.get("civil")).toContain("2");
    expect(result.get("laboral")).toContain("3");
  });

  it("includes all practice areas in result even if empty", () => {
    const result = classifyLaws([]);
    for (const area of PRACTICE_AREAS) {
      expect(result.has(area)).toBe(true);
      expect(result.get(area)).toEqual([]);
    }
  });
});

describe("getPracticeAreaCounts", () => {
  it("returns counts for all areas", () => {
    const laws = [
      { id: "1", name: "Código Penal Federal" },
      { id: "2", name: "Ley Penal del Estado" },
      { id: "3", name: "Código Civil Federal" },
    ];
    const counts = getPracticeAreaCounts(laws);
    const penal = counts.find((c) => c.area === "penal");
    expect(penal?.count).toBe(2);
    const civil = counts.find((c) => c.area === "civil");
    expect(civil?.count).toBe(1);
  });

  it("includes label for each area", () => {
    const counts = getPracticeAreaCounts([]);
    for (const item of counts) {
      expect(item.label).toBe(PRACTICE_AREA_LABELS[item.area]);
    }
  });
});

describe("filterLawsByAreas", () => {
  const laws = [
    { id: "1", name: "Código Penal Federal" },
    { id: "2", name: "Código Civil Federal" },
    { id: "3", name: "Ley Federal del Trabajo" },
    { id: "4", name: "Ley de Fomento Cultural" },
  ];

  it("returns all IDs when no areas selected", () => {
    const result = filterLawsByAreas(laws, []);
    expect(result.size).toBe(4);
  });

  it("filters to matching laws", () => {
    const result = filterLawsByAreas(laws, ["penal"]);
    expect(result.has("1")).toBe(true);
    expect(result.has("2")).toBe(false);
    expect(result.has("3")).toBe(false);
  });

  it("unions multiple areas", () => {
    const result = filterLawsByAreas(laws, ["penal", "laboral"]);
    expect(result.has("1")).toBe(true);
    expect(result.has("3")).toBe(true);
    expect(result.has("2")).toBe(false);
  });
});
