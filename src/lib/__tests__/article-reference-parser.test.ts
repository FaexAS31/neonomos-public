import { describe, it, expect } from "vitest";
import { parseArticleReference } from "../article-reference-parser";

describe("parseArticleReference", () => {
  it("parses 'Art. 123' with prefix", () => {
    const result = parseArticleReference("Art. 123");
    expect(result).not.toBeNull();
    expect(result!.articleNum).toBe("123");
    expect(result!.codeHint).toBeNull();
  });

  it("parses 'articulo 16 constitucional' with law hint", () => {
    const codes = [{ id: "cpeum_federal", name: "Constitución Política" }];
    const result = parseArticleReference("articulo 16 constitucional", codes);
    expect(result).not.toBeNull();
    expect(result!.articleNum).toBe("16");
    expect(result!.codeHint).toBe("constitucional");
  });

  it("parses bare number '42'", () => {
    const result = parseArticleReference("42");
    expect(result).not.toBeNull();
    expect(result!.articleNum).toBe("42");
  });

  it("parses article with bis suffix", () => {
    const result = parseArticleReference("Art. 315 bis");
    expect(result).not.toBeNull();
    expect(result!.articleNum).toBe("315 bis");
  });

  it("returns null for conceptual queries", () => {
    expect(parseArticleReference("homicidio calificado")).toBeNull();
    expect(parseArticleReference("derecho laboral")).toBeNull();
  });

  it("returns null for empty input", () => {
    expect(parseArticleReference("")).toBeNull();
    expect(parseArticleReference("   ")).toBeNull();
  });

  it("parses 'Art 123 CPF' with code hint", () => {
    const codes = [{ id: "cpf_federal", name: "Código Penal Federal" }];
    const result = parseArticleReference("Art 123 CPF", codes);
    expect(result).not.toBeNull();
    expect(result!.articleNum).toBe("123");
    expect(result!.codeHint).toBe("CPF");
    expect(result!.codeId).toBe("cpf_federal");
  });
});
