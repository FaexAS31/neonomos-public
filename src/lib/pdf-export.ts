import PDFDocument from "pdfkit";

// --- Types ---

export interface ExportNote {
  noteType: "highlight" | "general" | "doctrine";
  selectedText: string | null;
  noteContent: string;
  doctrineAuthor: string | null;
  doctrineWork: string | null;
  doctrinePage: string | null;
}

export interface ExportArticle {
  articleNum: string;
  codeName: string;
  book: string;
  title: string;
  chapter: string;
  content: string;
  summary: string | null;
  notes: ExportNote[];
}

export interface ExportArgument {
  title: string;
  argumentType: string;
  content: string;
  status: string;
  sources: { sourceType: string; excerpt: string | null }[];
}

export interface ExportConnection {
  sourceArticleNum: string;
  sourceCodeName: string;
  targetArticleNum: string;
  targetCodeName: string;
  note: string | null;
}

export interface ExportData {
  expedienteName: string;
  description: string | null;
  exportDate: string;
  articleCount: number;
  noteCount: number;
  connectionCount: number;
  articlesByLaw: Map<string, ExportArticle[]>;
  arguments: ExportArgument[];
  connections: ExportConnection[];
}

// --- Helpers ---

const MARGIN = 50;
const PAGE_WIDTH = 612; // LETTER
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2;

/** Natural sort comparator for article numbers (1, 2, 10 not 1, 10, 2) */
function naturalCompare(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
}

function addPageNumbers(doc: PDFKit.PDFDocument) {
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    doc
      .fontSize(8)
      .fillColor("#999999")
      .text(`Página ${i + 1}`, MARGIN, 745, {
        width: CONTENT_WIDTH,
        align: "right",
      });
  }
}

// --- Main ---

export async function generateExpedientePdf(
  data: ExportData
): Promise<Buffer> {
  const doc = new PDFDocument({
    size: "LETTER",
    margin: MARGIN,
    bufferPages: true,
    info: {
      Title: `Expediente: ${data.expedienteName}`,
      Author: "Neonomos",
      Creator: "Neonomos — neonomos.com",
    },
  });

  const chunks: Buffer[] = [];
  doc.on("data", (chunk: Buffer) => chunks.push(chunk));
  const finished = new Promise<Buffer>((resolve) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
  });

  // ── Header ──
  doc
    .fontSize(16)
    .fillColor("#111111")
    .text("NEONOMOS", { align: "center" })
    .fontSize(10)
    .fillColor("#666666")
    .text("Exportación de Investigación", { align: "center" })
    .moveDown(1.5);

  doc
    .fontSize(12)
    .fillColor("#111111")
    .text(`Expediente: ${data.expedienteName}`);

  if (data.description) {
    doc
      .fontSize(10)
      .fillColor("#444444")
      .text(`Descripción: ${data.description}`);
  }

  doc
    .fontSize(10)
    .fillColor("#444444")
    .text(`Fecha: ${data.exportDate}`)
    .text(
      `Artículos: ${data.articleCount}  ·  Notas: ${data.noteCount}  ·  Conexiones: ${data.connectionCount}`
    )
    .moveDown(0.5);

  // Separator
  doc
    .moveTo(MARGIN, doc.y)
    .lineTo(PAGE_WIDTH - MARGIN, doc.y)
    .strokeColor("#333333")
    .lineWidth(2)
    .stroke()
    .moveDown(1);

  // ── Articles Section ──
  doc.fontSize(14).fillColor("#111111").text("ARTÍCULOS").moveDown(0.5);

  const lawNames = Array.from(data.articlesByLaw.keys()).sort();

  for (const lawName of lawNames) {
    const articles = data.articlesByLaw.get(lawName)!;
    articles.sort((a, b) => naturalCompare(a.articleNum, b.articleNum));

    // Law heading
    doc
      .fontSize(12)
      .fillColor("#222222")
      .text(`▸ ${lawName}`, { continued: false })
      .moveDown(0.3);

    for (const article of articles) {
      // Check space — add page if less than 100pt remaining
      if (doc.y > 680) doc.addPage();

      // Article heading
      doc
        .fontSize(11)
        .fillColor("#111111")
        .text(`  Artículo ${article.articleNum}`);

      // Hierarchy path
      const hierarchy = [article.book, article.title, article.chapter]
        .filter(Boolean)
        .join(" > ");
      if (hierarchy) {
        doc.fontSize(8).fillColor("#888888").text(`  ${hierarchy}`);
      }

      // Thin separator
      doc
        .moveTo(MARGIN + 10, doc.y + 3)
        .lineTo(PAGE_WIDTH - MARGIN - 10, doc.y + 3)
        .strokeColor("#cccccc")
        .lineWidth(0.5)
        .stroke();
      doc.y += 8;

      // Summary
      if (article.summary) {
        doc
          .fontSize(9)
          .fillColor("#555555")
          .font("Helvetica-Oblique")
          .text(`  Resumen: ${article.summary}`, { indent: 10 })
          .font("Helvetica")
          .moveDown(0.3);
      }

      // Content
      doc
        .fontSize(9)
        .fillColor("#333333")
        .text(article.content, { indent: 10 })
        .moveDown(0.3);

      // Notes
      if (article.notes.length > 0) {
        doc
          .fontSize(9)
          .fillColor("#444444")
          .font("Helvetica-Bold")
          .text("    Notas:", { continued: false })
          .font("Helvetica");

        for (const note of article.notes) {
          if (note.noteType === "highlight" && note.selectedText) {
            doc
              .fontSize(8)
              .fillColor("#666666")
              .font("Helvetica-Oblique")
              .text(`    ■ "${note.selectedText}"`, { indent: 20 })
              .font("Helvetica")
              .fillColor("#333333")
              .text(`      → ${note.noteContent}`, { indent: 20 });
          } else if (note.noteType === "doctrine" && note.doctrineAuthor) {
            const page = note.doctrinePage ? `, p. ${note.doctrinePage}` : "";
            doc
              .fontSize(8)
              .fillColor("#333333")
              .font("Helvetica-Bold")
              .text(`    ◆ ${note.doctrineAuthor}`, { indent: 20, continued: false })
              .font("Helvetica-Oblique")
              .text(`      ${note.doctrineWork}${page}`, { indent: 20 })
              .font("Helvetica");
            if (note.noteContent) {
              doc.fillColor("#555555").text(`      ${note.noteContent}`, { indent: 20 });
            }
          } else {
            doc
              .fontSize(8)
              .fillColor("#333333")
              .text(`    ● ${note.noteContent}`, { indent: 20 });
          }
        }
        doc.moveDown(0.3);
      }

      // Article separator
      doc
        .moveTo(MARGIN + 10, doc.y + 2)
        .lineTo(PAGE_WIDTH - MARGIN - 10, doc.y + 2)
        .strokeColor("#cccccc")
        .lineWidth(0.5)
        .stroke();
      doc.y += 10;
    }

    doc.moveDown(0.5);
  }

  // ── Arguments Section ──
  const finalArguments = data.arguments.filter((a) => a.content);
  if (finalArguments.length > 0) {
    if (doc.y > 650) doc.addPage();

    doc
      .moveTo(MARGIN, doc.y)
      .lineTo(PAGE_WIDTH - MARGIN, doc.y)
      .strokeColor("#333333")
      .lineWidth(2)
      .stroke()
      .moveDown(1);

    doc.fontSize(14).fillColor("#111111").text("ARGUMENTOS").moveDown(0.5);

    const typeLabels: Record<string, string> = {
      claim: "Pretensión",
      defense: "Defensa",
      constitutional: "Constitucional",
      procedural: "Procesal",
    };

    for (const arg of finalArguments) {
      if (doc.y > 680) doc.addPage();

      doc
        .fontSize(11)
        .fillColor("#111111")
        .text(`  ${arg.title}`)
        .fontSize(8)
        .fillColor("#888888")
        .text(`  Tipo: ${typeLabels[arg.argumentType] || arg.argumentType} · Estado: ${arg.status}`);

      doc
        .moveTo(MARGIN + 10, doc.y + 3)
        .lineTo(PAGE_WIDTH - MARGIN - 10, doc.y + 3)
        .strokeColor("#cccccc")
        .lineWidth(0.5)
        .stroke();
      doc.y += 8;

      doc
        .fontSize(9)
        .fillColor("#333333")
        .text(arg.content, { indent: 10 })
        .moveDown(0.3);

      if (arg.sources.length > 0) {
        doc
          .fontSize(8)
          .fillColor("#666666")
          .text("    Fuentes:", { continued: false });
        for (const source of arg.sources) {
          doc.text(`    · [${source.sourceType}] ${source.excerpt || ""}`, {
            indent: 20,
          });
        }
        doc.moveDown(0.3);
      }

      doc
        .moveTo(MARGIN + 10, doc.y + 2)
        .lineTo(PAGE_WIDTH - MARGIN - 10, doc.y + 2)
        .strokeColor("#cccccc")
        .lineWidth(0.5)
        .stroke();
      doc.y += 10;
    }

    doc.moveDown(0.5);
  }

  // ── Connections Section ──
  if (data.connections.length > 0) {
    if (doc.y > 650) doc.addPage();

    doc
      .moveTo(MARGIN, doc.y)
      .lineTo(PAGE_WIDTH - MARGIN, doc.y)
      .strokeColor("#333333")
      .lineWidth(2)
      .stroke()
      .moveDown(1);

    doc.fontSize(14).fillColor("#111111").text("CONEXIONES").moveDown(0.5);

    for (const conn of data.connections) {
      doc
        .fontSize(9)
        .fillColor("#333333")
        .text(
          `  Art. ${conn.sourceArticleNum} (${conn.sourceCodeName}) ↔ Art. ${conn.targetArticleNum} (${conn.targetCodeName})`
        );
      if (conn.note) {
        doc
          .fontSize(8)
          .fillColor("#666666")
          .text(`  Nota: ${conn.note}`, { indent: 10 });
      }
      doc.moveDown(0.3);
    }
  }

  // ── Footer separator ──
  if (doc.y > 680) doc.addPage();
  doc
    .moveTo(MARGIN, doc.y + 5)
    .lineTo(PAGE_WIDTH - MARGIN, doc.y + 5)
    .strokeColor("#333333")
    .lineWidth(2)
    .stroke();
  doc.y += 15;

  doc
    .fontSize(8)
    .fillColor("#999999")
    .text("Exportado desde Neonomos · neonomos.com", { align: "center" })
    .text(new Date().toISOString(), { align: "center" });

  // Page numbers
  addPageNumbers(doc);

  doc.end();
  return finished;
}
