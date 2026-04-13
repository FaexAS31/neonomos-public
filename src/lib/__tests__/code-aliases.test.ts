import { describe, it, expect } from "vitest";
import { resolveCodeHint } from "../code-aliases";

const MOCK_CODES = [
  { id: "cpf_federal", name: "Código Penal Federal" },
  { id: "ccf_federal", name: "Código Civil Federal" },
  { id: "cpeum_federal", name: "Constitución Política de los Estados Unidos Mexicanos" },
  { id: "lft_federal", name: "Ley Federal del Trabajo" },
];

describe("resolveCodeHint", () => {
  it("resolves known alias 'cpf'", () => {
    expect(resolveCodeHint("cpf", MOCK_CODES)).toBe("cpf_federal");
  });

  it("resolves known alias 'constitucion'", () => {
    expect(resolveCodeHint("constitucion", MOCK_CODES)).toBe("cpeum_federal");
  });

  it("resolves case-insensitively", () => {
    expect(resolveCodeHint("CPF", MOCK_CODES)).toBe("cpf_federal");
    expect(resolveCodeHint("CNPP", MOCK_CODES)).toBe("cnpp_federal");
  });

  it("resolves by direct code_id match", () => {
    expect(resolveCodeHint("cpf_federal", MOCK_CODES)).toBe("cpf_federal");
  });

  it("resolves by substring match against name", () => {
    expect(resolveCodeHint("Penal Federal", MOCK_CODES)).toBe("cpf_federal");
  });

  it("returns null for unknown hint", () => {
    expect(resolveCodeHint("unknown_code", MOCK_CODES)).toBeNull();
  });

  it("returns null for empty hint", () => {
    expect(resolveCodeHint("", MOCK_CODES)).toBeNull();
    expect(resolveCodeHint("  ", MOCK_CODES)).toBeNull();
  });
});
