/**
 * Parser for structured article references in user input.
 *
 * Detects patterns like "Art. 123 CPF", "articulo 16 constitucional",
 * "315 bis CNPP" and extracts the article number + optional law hint.
 *
 * Returns null for conceptual queries ("homicidio calificado").
 */

import { resolveCodeHint } from "./code-aliases";

export interface ParsedReference {
  articleNum: string;
  codeHint: string | null;
  codeId: string | null;
  raw: string;
}

// Known article suffixes (matches scraper/src/parsers/article.py SUFFIXES)
const SUFFIXES = new Set([
  "bis", "ter", "quater", "quinquies", "quinqies",
  "sexies", "sexties", "sextus", "septies", "octies",
]);

// Main pattern: optional "art[iculo]" prefix + number + optional suffix + optional law hint
// Group 1: article number (digits)
// Group 2: optional suffix (bis, ter, etc.)
// Group 3: optional sub-number after suffix
// Group 4: everything after — the law hint
const ARTICLE_REF_RE =
  /^(?:art[íi]?c?u?l?o?s?\.?\s+)?(\d+)\s*(bis|ter|qu[aá]ter|quinquies|sexies|septies|octies)?\s*(\d+)?\s*(?:del?\s+)?(.+)?$/i;

// Bare number pattern: just a number (possibly with suffix), no article prefix
const BARE_NUMBER_RE = /^(\d+)\s*(bis|ter|qu[aá]ter|quinquies|sexies|septies|octies)?\s*(\d+)?$/i;

/**
 * Normalize an article number to match the DB canonical form.
 * Mirrors scraper/src/parsers/article.py normalize_article_num().
 */
function normalizeArticleNum(num: string, suffix: string | null, subNum: string | null): string {
  let result = num.trim();
  if (suffix) {
    result += ` ${suffix.toLowerCase()}`;
  }
  if (subNum) {
    result += ` ${subNum}`;
  }
  return result;
}

/**
 * Parse user input to detect a structured article reference.
 *
 * Returns ParsedReference if the input looks like an article reference,
 * or null if it looks like a conceptual/free-text query.
 */
export function parseArticleReference(
  input: string,
  codes?: { id: string; name: string }[]
): ParsedReference | null {
  const trimmed = input.trim();
  if (!trimmed || trimmed.length < 1) return null;

  // Try the full pattern first (with "art" prefix)
  const hasArticlePrefix = /^art[íi]?c?u?l?o?s?\.?\s/i.test(trimmed);
  const match = ARTICLE_REF_RE.exec(trimmed);

  if (match && hasArticlePrefix) {
    const [, num, suffix, subNum, hintRaw] = match;
    const articleNum = normalizeArticleNum(num, suffix ?? null, subNum ?? null);
    const hint = hintRaw?.trim() || null;
    const codeId = hint && codes ? resolveCodeHint(hint, codes) : null;

    return { articleNum, codeHint: hint, codeId, raw: trimmed };
  }

  // Try bare number + optional suffix (e.g., "123 bis")
  // Only if the entire input is a number pattern — no extra words that suggest a concept query
  const bareMatch = BARE_NUMBER_RE.exec(trimmed);
  if (bareMatch) {
    const [, num, suffix, subNum] = bareMatch;
    const articleNum = normalizeArticleNum(num, suffix ?? null, subNum ?? null);
    return { articleNum, codeHint: null, codeId: null, raw: trimmed };
  }

  // Try: number + law hint without "art" prefix, e.g. "123 CPF" or "16 constitucional"
  // Must start with a number followed by non-numeric text
  const numPlusHintRe = /^(\d+)\s*(bis|ter|qu[aá]ter|quinquies|sexies|septies|octies)?\s*(\d+)?\s+(.+)$/i;
  const numHintMatch = numPlusHintRe.exec(trimmed);
  if (numHintMatch) {
    const [, num, suffix, subNum, hintRaw] = numHintMatch;
    // If the "hint" part contains only known suffixes, it's not a law hint
    const hint = hintRaw.trim();
    if (SUFFIXES.has(hint.toLowerCase())) {
      const articleNum = normalizeArticleNum(num, hint, subNum ?? null);
      return { articleNum, codeHint: null, codeId: null, raw: trimmed };
    }
    const articleNum = normalizeArticleNum(num, suffix ?? null, subNum ?? null);
    const codeId = codes ? resolveCodeHint(hint, codes) : null;
    return { articleNum, codeHint: hint, codeId, raw: trimmed };
  }

  return null;
}
