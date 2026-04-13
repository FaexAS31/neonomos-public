/**
 * Batch script: generate summaries and knowledge paths for articles using GPT-4o-mini.
 *
 * Usage:
 *   npx tsx scripts/generate-summaries.ts [--limit 50] [--dry-run]
 *
 * Requires OPENAI_API_KEY in env (or .env).
 */

import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";
import { PrismaClient } from "../src/generated/prisma/client.js";

const BATCH_SIZE = parseInt(process.argv.find((a) => a.startsWith("--limit="))?.split("=")[1] ?? "50", 10);
const DRY_RUN = process.argv.includes("--dry-run");
const DELAY_MS = 500; // between API calls

const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
if (!OPENAI_API_KEY) {
  console.error("Missing OPENAI_API_KEY");
  process.exit(1);
}

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error("Missing DATABASE_URL");
  process.exit(1);
}

// Prisma setup with pg adapter
const pool = new pg.Pool({ connectionString: DATABASE_URL });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

const SYSTEM_PROMPT = `Eres un experto en derecho mexicano. Tu tarea es analizar articulos de ley y generar contenido educativo para abogados y no-abogados.

Responde SIEMPRE en JSON valido con esta estructura exacta:
{
  "summary": "Explicacion en lenguaje simple (3-4 oraciones). No parafrasees, explica PARA QUE sirve el articulo.",
  "coreConcept": "Concepto legal central que regula el articulo (1-2 parrafos educativos).",
  "legalRequirements": [
    { "element": "Nombre del requisito", "explanation": "Explicacion breve" }
  ]
}

Reglas:
- El summary debe ser comprensible por alguien sin formacion legal
- El coreConcept es educativo, no tecnico
- Los legalRequirements son los elementos que deben existir para que la regla aplique
- Si el articulo no establece requisitos concretos (ej. es un articulo transitorio), devuelve legalRequirements como array vacio
- Todo en espanol`;

interface GeneratedContent {
  summary: string;
  coreConcept: string;
  legalRequirements: { element: string; explanation: string }[];
}

async function callOpenAI(content: string): Promise<GeneratedContent> {
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${OPENAI_API_KEY}`,
    },
    body: JSON.stringify({
      model: "gpt-4o-mini",
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        {
          role: "user",
          content: `Analiza el siguiente articulo de ley mexicana:\n\n${content.slice(0, 4000)}`,
        },
      ],
      temperature: 0.3,
      response_format: { type: "json_object" },
    }),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`OpenAI API error ${res.status}: ${err}`);
  }

  const data = await res.json();
  const raw = data.choices?.[0]?.message?.content;
  if (!raw) throw new Error("Empty OpenAI response");

  return JSON.parse(raw) as GeneratedContent;
}

async function main() {
  console.log(`Fetching up to ${BATCH_SIZE} articles without summary...`);

  const articles = await prisma.article.findMany({
    where: { summary: null },
    select: { id: true, articleNum: true, codeId: true, content: true },
    take: BATCH_SIZE,
    orderBy: { codeId: "asc" },
  });

  console.log(`Found ${articles.length} articles to process.`);
  if (articles.length === 0) {
    console.log("Nothing to do.");
    return;
  }

  let success = 0;
  let errors = 0;

  for (const art of articles) {
    const label = `Art. ${art.articleNum} (${art.codeId})`;
    try {
      if (DRY_RUN) {
        console.log(`[DRY RUN] Would process: ${label}`);
        continue;
      }

      const generated = await callOpenAI(art.content);

      await prisma.article.update({
        where: { id: art.id },
        data: {
          summary: generated.summary,
          knowledgePath: {
            coreConcept: generated.coreConcept,
            legalRequirements: generated.legalRequirements,
            caseInterpretations: [],
            jurisprudentialMeaning: null,
          },
        },
      });

      success++;
      console.log(`[OK] ${label}`);

      // Rate limit delay
      await new Promise((r) => setTimeout(r, DELAY_MS));
    } catch (err) {
      errors++;
      console.error(`[ERR] ${label}:`, err instanceof Error ? err.message : err);
    }
  }

  console.log(`\nDone. Success: ${success}, Errors: ${errors}`);
}

main()
  .catch((err) => {
    console.error("Fatal:", err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
