import type OpenAI from "openai";

const SYSTEM_PROMPT = `Eres un experto en derecho mexicano. Respondes en español formal y juridico.
Tu objetivo es explicar articulos de ley de forma clara, precisa y util para abogados litigantes.
Estructura tus respuestas con encabezados y viñetas cuando sea apropiado.
Si hay jurisprudencia vinculada, mencionala para dar mayor contexto.
No inventes informacion — si no conoces algo, indicalo claramente.`;

interface ArticleContext {
  articleNum: string;
  codeName: string;
  hierarchyPath: string;
  content: string;
  summary: string | null;
  jurisprudenceRubros: string[];
}

export type ExplainMode = "explain" | "simplify" | "practical" | "followup";

export function buildExplainMessages(
  mode: ExplainMode,
  ctx: ArticleContext,
  question?: string
): OpenAI.Chat.ChatCompletionMessageParam[] {
  const jurisContext =
    ctx.jurisprudenceRubros.length > 0
      ? `\n\nJurisprudencia vinculada:\n${ctx.jurisprudenceRubros.map((r) => `- ${r}`).join("\n")}`
      : "";

  const articleBlock = `Articulo ${ctx.articleNum} del ${ctx.codeName}
Ubicacion: ${ctx.hierarchyPath}
${ctx.summary ? `Resumen: ${ctx.summary}` : ""}

Texto del articulo:
${ctx.content}${jurisContext}`;

  const prompts: Record<ExplainMode, string> = {
    explain: `Explica el siguiente articulo de ley mexicana. Incluye:
1. **Objeto y alcance**: que regula y a quien aplica
2. **Elementos esenciales**: requisitos, plazos, condiciones clave
3. **Relacion sistematica**: como se conecta con otros articulos o leyes relevantes
4. **Consideraciones practicas**: aspectos importantes para el litigante

${articleBlock}`,

    simplify: `Simplifica el siguiente articulo de ley para que cualquier persona sin formacion juridica lo pueda entender.
Usa lenguaje cotidiano pero sin perder precision juridica. Usa analogias cuando ayude.

${articleBlock}`,

    practical: `Analiza el siguiente articulo desde una perspectiva practica de litigacion. Incluye:
1. **Aplicacion en juicio**: como se usa este articulo en la practica forense
2. **Carga probatoria**: que debe probar quien lo invoca
3. **Argumentacion tipica**: lineas de argumentacion comunes
4. **Riesgos y errores frecuentes**: errores que cometen los litigantes con este articulo

${articleBlock}`,

    followup: `Basandote en el siguiente articulo de ley, responde la pregunta del usuario de forma precisa y fundamentada.

${articleBlock}

Pregunta: ${question || ""}`,
  };

  return [
    { role: "system" as const, content: SYSTEM_PROMPT },
    { role: "user" as const, content: prompts[mode] },
  ];
}

export function buildArgumentDraftMessages(
  caseDescription: string,
  articles: { articleNum: string; codeName: string; content: string }[],
  jurisprudence: { rubro: string; tipo: string }[],
  argumentType: string
): OpenAI.Chat.ChatCompletionMessageParam[] {
  const articlesBlock = articles
    .map((a) => `Art. ${a.articleNum} (${a.codeName}): ${a.content.slice(0, 2000)}`)
    .join("\n\n");

  const jurisBlock =
    jurisprudence.length > 0
      ? `\nJurisprudencia relevante:\n${jurisprudence.map((j) => `- [${j.tipo}] ${j.rubro}`).join("\n")}`
      : "";

  const typeLabels: Record<string, string> = {
    claim: "demanda o pretension",
    defense: "defensa o contestacion",
    constitutional: "inconstitucionalidad o amparo",
    procedural: "procedimiento o incidente",
  };

  return [
    {
      role: "system" as const,
      content: `Eres un abogado litigante mexicano redactando un argumento juridico.
Redacta en español formal, con estructura clara: fundamento legal, desarrollo argumental, y conclusion.
Cita articulos y jurisprudencia de forma precisa. No inventes fuentes.`,
    },
    {
      role: "user" as const,
      content: `Redacta un borrador de argumento de tipo "${typeLabels[argumentType] || argumentType}" para el siguiente caso.

Contexto del caso: ${caseDescription}

Articulos fundamento:
${articlesBlock}
${jurisBlock}

Genera un argumento juridico bien fundamentado y estructurado.`,
    },
  ];
}
