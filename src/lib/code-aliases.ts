/**
 * Map of common abbreviations used by Mexican lawyers to canonical code_id values.
 *
 * code_id values must match those in scraper/src/config/codes_*.yaml.
 * Aliases are case-insensitive.
 */

const CODE_ALIAS_MAP: Record<string, string[]> = {
  // Federal codes (codigos)
  cpf_federal:    ["cpf", "codigo penal", "codigo penal federal", "penal federal", "c penal", "cp"],
  cnpp_federal:   ["cnpp", "codigo nacional de procedimientos penales", "procedimientos penales", "nacional procedimientos penales"],
  ccf_federal:    ["ccf", "codigo civil", "codigo civil federal", "civil federal", "c civil"],
  cff_federal:    ["cff", "codigo fiscal", "codigo fiscal de la federacion", "fiscal federacion", "c fiscal"],
  ccom_federal:   ["ccom", "codigo de comercio", "comercio", "c comercio"],
  cnpcf_federal:  ["cnpcf", "codigo nacional de procedimientos civiles", "procedimientos civiles"],
  cmpp_federal:   ["cmpp", "codigo militar de procedimientos penales", "militar procedimientos penales"],
  cfpc_federal:   ["cfpc", "codigo federal de procedimientos civiles", "federal procedimientos civiles"],

  // Constitution
  cpeum_federal:  ["cpeum", "constitucion", "constitucional", "carta magna", "const", "constitucion federal",
                   "constitucion politica", "constitucion politica de los estados unidos mexicanos"],

  // Key federal laws
  lamp_federal:   ["la", "ley de amparo", "amparo"],
  lft_federal:    ["lft", "ley federal del trabajo", "federal trabajo"],
};

// Inverted index: alias → code_id (built once)
const ALIAS_INDEX = new Map<string, string>();
for (const [codeId, aliases] of Object.entries(CODE_ALIAS_MAP)) {
  for (const alias of aliases) {
    ALIAS_INDEX.set(alias.toLowerCase(), codeId);
  }
}

/**
 * Resolve a user-provided law hint to a code_id.
 *
 * Strategy:
 * 1. Exact match against alias map (case-insensitive)
 * 2. Substring match against code names from DB
 *
 * Returns the first matching code_id, or null.
 */
export function resolveCodeHint(
  hint: string,
  codes: { id: string; name: string }[]
): string | null {
  const normalized = hint.toLowerCase().trim();
  if (!normalized) return null;

  // 1. Alias map lookup
  const fromAlias = ALIAS_INDEX.get(normalized);
  if (fromAlias) return fromAlias;

  // 2. Check if hint matches any code_id directly
  const directMatch = codes.find((c) => c.id.toLowerCase() === normalized);
  if (directMatch) return directMatch.id;

  // 3. Substring match against code names (case-insensitive)
  // Prioritize shorter names (more specific matches) by sorting by name length
  const candidates = codes
    .filter((c) => c.name.toLowerCase().includes(normalized))
    .sort((a, b) => a.name.length - b.name.length);

  if (candidates.length > 0) return candidates[0].id;

  // 4. Try matching hint words against code names
  const words = normalized.split(/\s+/).filter((w) => w.length > 2);
  if (words.length >= 2) {
    const multiWordMatch = codes.find((c) => {
      const nameLower = c.name.toLowerCase();
      return words.every((w) => nameLower.includes(w));
    });
    if (multiWordMatch) return multiWordMatch.id;
  }

  return null;
}
