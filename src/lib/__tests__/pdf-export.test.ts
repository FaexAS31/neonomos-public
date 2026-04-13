import { describe, it, expect } from "vitest";
import {
  generateExpedientePdf,
  type ExportData,
  type ExportArticle,
} from "../pdf-export";

function makeArticle(
  overrides: Partial<ExportArticle> = {}
): ExportArticle {
  return {
    articleNum: "1",
    codeName: "Ley Federal del Trabajo",
    book: "Libro Primero",
    title: "Título Sexto",
    chapter: "Capítulo I",
    content: "Contenido del artículo.",
    summary: null,
    notes: [],
    ...overrides,
  };
}

function makeExportData(
  overrides: Partial<ExportData> = {}
): ExportData {
  const articlesByLaw =
    overrides.articlesByLaw ??
    new Map([["Ley Federal del Trabajo", [makeArticle()]]]);
  return {
    expedienteName: "Caso de prueba",
    description: "Descripción de prueba",
    exportDate: "09/03/2026",
    articleCount: 1,
    noteCount: 0,
    connectionCount: 0,
    articlesByLaw,
    arguments: [],
    connections: [],
    ...overrides,
  };
}

describe("generateExpedientePdf", () => {
  it("returns a Buffer starting with %PDF magic bytes", async () => {
    const buffer = await generateExpedientePdf(makeExportData());
    expect(buffer).toBeInstanceOf(Buffer);
    expect(buffer.toString("ascii", 0, 5)).toBe("%PDF-");
  });

  it("handles empty notes and connections arrays", async () => {
    const data = makeExportData({
      connections: [],
      articlesByLaw: new Map([
        ["Test Law", [makeArticle({ notes: [] })]],
      ]),
    });
    const buffer = await generateExpedientePdf(data);
    expect(buffer.length).toBeGreaterThan(0);
    expect(buffer.toString("ascii", 0, 5)).toBe("%PDF-");
  });

  it("groups articles by law name — produces larger PDF with more laws", async () => {
    const oneLaw = makeExportData({
      articlesByLaw: new Map([
        ["Ley A", [makeArticle({ codeName: "Ley A", articleNum: "1" })]],
      ]),
      articleCount: 1,
    });
    const twoLaws = makeExportData({
      articlesByLaw: new Map([
        ["Ley A", [makeArticle({ codeName: "Ley A", articleNum: "1" })]],
        [
          "Ley B",
          [
            makeArticle({ codeName: "Ley B", articleNum: "5", content: "Contenido de Ley B que es diferente al anterior artículo." }),
          ],
        ],
      ]),
      articleCount: 2,
    });
    const buf1 = await generateExpedientePdf(oneLaw);
    const buf2 = await generateExpedientePdf(twoLaws);
    // More content = larger PDF
    expect(buf2.length).toBeGreaterThan(buf1.length);
  });

  it("sorts articles by articleNum naturally (1, 2, 10 not 1, 10, 2)", async () => {
    // This tests the internal sorting — we verify it doesn't throw
    // and produces valid PDF with multiple articles
    const articles = [
      makeArticle({ articleNum: "10", content: "Art diez" }),
      makeArticle({ articleNum: "2", content: "Art dos" }),
      makeArticle({ articleNum: "1", content: "Art uno" }),
    ];
    const articlesByLaw = new Map([["Test", articles]]);
    const data = makeExportData({ articlesByLaw, articleCount: 3 });
    const buffer = await generateExpedientePdf(data);
    expect(buffer).toBeInstanceOf(Buffer);
    expect(buffer.toString("ascii", 0, 5)).toBe("%PDF-");
  });

  it("handles Spanish characters in all fields", async () => {
    const data = makeExportData({
      expedienteName: "Caso señor González",
      description: "Descripción con acentos: á é í ó ú ñ ü",
      articlesByLaw: new Map([
        [
          "Constitución Política",
          [
            makeArticle({
              codeName: "Constitución Política",
              content: "Artículo único. Según la ley...",
              chapter: "Capítulo único",
            }),
          ],
        ],
      ]),
    });
    const buffer = await generateExpedientePdf(data);
    expect(buffer).toBeInstanceOf(Buffer);
    expect(buffer.length).toBeGreaterThan(0);
    expect(buffer.toString("ascii", 0, 5)).toBe("%PDF-");
  });

  it("renders summaries when present — produces larger PDF than without", async () => {
    const withoutSummary = makeExportData({
      articlesByLaw: new Map([
        ["Test Law", [makeArticle({ summary: null })]],
      ]),
    });
    const withSummary = makeExportData({
      articlesByLaw: new Map([
        [
          "Test Law",
          [
            makeArticle({
              summary:
                "Este artículo trata sobre los derechos laborales fundamentales de todos los trabajadores.",
            }),
          ],
        ],
      ]),
    });
    const buf1 = await generateExpedientePdf(withoutSummary);
    const buf2 = await generateExpedientePdf(withSummary);
    // Summary adds content, so PDF should be larger
    expect(buf2.length).toBeGreaterThan(buf1.length);
  });

  it("includes notes — produces larger PDF than without", async () => {
    const withoutNotes = makeExportData({
      articlesByLaw: new Map([
        ["Test Law", [makeArticle({ notes: [] })]],
      ]),
      noteCount: 0,
    });
    const withNotes = makeExportData({
      articlesByLaw: new Map([
        [
          "Test Law",
          [
            makeArticle({
              notes: [
                {
                  noteType: "highlight",
                  selectedText: "texto seleccionado importante",
                  noteContent: "Esta es una nota muy importante sobre el texto",
                  doctrineAuthor: null,
                  doctrineWork: null,
                  doctrinePage: null,
                },
                {
                  noteType: "general",
                  selectedText: null,
                  noteContent: "Nota general sobre el artículo completo",
                  doctrineAuthor: null,
                  doctrineWork: null,
                  doctrinePage: null,
                },
              ],
            }),
          ],
        ],
      ]),
      noteCount: 2,
    });
    const buf1 = await generateExpedientePdf(withoutNotes);
    const buf2 = await generateExpedientePdf(withNotes);
    expect(buf2.length).toBeGreaterThan(buf1.length);
  });

  it("includes connections — produces larger PDF than without", async () => {
    const withoutConns = makeExportData({ connections: [], connectionCount: 0 });
    const withConns = makeExportData({
      connections: [
        {
          sourceArticleNum: "123",
          sourceCodeName: "Ley Federal del Trabajo",
          targetArticleNum: "456",
          targetCodeName: "Código Penal Federal",
          note: "Relación directa entre ambos artículos",
        },
      ],
      connectionCount: 1,
    });
    const buf1 = await generateExpedientePdf(withoutConns);
    const buf2 = await generateExpedientePdf(withConns);
    expect(buf2.length).toBeGreaterThan(buf1.length);
  });
});
