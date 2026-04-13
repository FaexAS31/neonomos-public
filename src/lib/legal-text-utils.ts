// Expanded Roman numeral regex (covers I through MMMCMXCIX)
// Lookahead ensures at least one Roman character before the separator
const ROMAN_RE =
  /^(?=[IVXLCDM])(M{0,3})(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})[\.\-\)]\s/;

const FRACTION_RE = /^(?:[a-z]\)|\d{1,2}[\.\)]\s)/;
// Requires at least 3 uppercase letters to avoid false positives on numbers/punctuation
const CAPS_LINE_RE = /^(?=(?:.*[A-ZÁÉÍÓÚÑÜ]){3})[A-ZÁÉÍÓÚÑÜ\s\d\.\-:]{10,}$/;

export type LineFormat = "roman" | "fraction" | "header" | "normal";

export function classifyLine(trimmedLine: string): LineFormat {
  if (!trimmedLine) return "normal";
  if (ROMAN_RE.test(trimmedLine)) return "roman";
  if (FRACTION_RE.test(trimmedLine)) return "fraction";
  if (CAPS_LINE_RE.test(trimmedLine) && trimmedLine.length < 120)
    return "header";
  return "normal";
}

export function lineFormatClass(format: LineFormat): string {
  switch (format) {
    case "roman":
      return "ml-6";
    case "fraction":
      return "ml-10";
    case "header":
      return "font-semibold mt-1";
    default:
      return "";
  }
}

// Regex to detect article references in legal text
// Matches: artículo 42, art. 42, Art. 42 Bis, artículos 42, etc.
const ARTICLE_REF_RE =
  /\b(art[íi]culos?|arts?)\.?\s+(\d+(?:\s*(?:bis|ter|qu[aá]ter|quinquies))?)\b/gi;

// Enumerated continuation: ", 25", "y 25", "e 25", "al 25", "& 25" after an initial article reference
const ENUM_CONTINUATION_RE =
  /(?:\s*[,&]\s*|\s+y\s+|\s+e\s+|\s+al\s+)(\d+(?:\s*(?:bis|ter|qu[aá]ter|quinquies))?)\b/gi;

export interface ArticleReference {
  fullMatch: string;
  articleNum: string;
  index: number;
  endIndex: number;
}

export function findArticleReferences(text: string): ArticleReference[] {
  const refs: ArticleReference[] = [];
  let match: RegExpExecArray | null;
  const re = new RegExp(ARTICLE_REF_RE.source, "gi");

  while ((match = re.exec(text)) !== null) {
    refs.push({
      fullMatch: match[0],
      articleNum: match[2].trim(),
      index: match.index,
      endIndex: match.index + match[0].length,
    });

    // Look for enumerated continuations after this match: ", 25 y 30"
    const afterPos = match.index + match[0].length;
    const afterText = text.slice(afterPos);
    const enumRe = new RegExp(ENUM_CONTINUATION_RE.source, "gi");
    let enumMatch: RegExpExecArray | null;
    let lastEnumEnd = 0;

    while ((enumMatch = enumRe.exec(afterText)) !== null) {
      // Only match if continuation starts exactly where the previous ended
      if (enumMatch.index !== lastEnumEnd) break;

      const absIndex = afterPos + enumMatch.index;
      refs.push({
        fullMatch: enumMatch[0].replace(/^\s*[,]\s*|\s+(?:y|e|al)\s+/, ""),
        articleNum: enumMatch[1].trim(),
        index: absIndex,
        endIndex: absIndex + enumMatch[0].length,
      });
      lastEnumEnd = enumMatch.index + enumMatch[0].length;

      // Advance the main regex past the enumerated block
      re.lastIndex = afterPos + lastEnumEnd;
    }
  }

  // Sort by position and deduplicate
  refs.sort((a, b) => a.index - b.index);
  const seen = new Set<number>();
  return refs.filter((r) => {
    if (seen.has(r.index)) return false;
    seen.add(r.index);
    return true;
  });
}

// ─── Note segment builder ────────────────────────────

export type TextSegment = {
  text: string;
  offset: number;
  noteId?: string;
  color?: string;
};

export function buildSegments(
  content: string,
  notes: { id: string; startOffset: number; endOffset: number; color?: string }[]
): TextSegment[] {
  if (notes.length === 0) return [{ text: content, offset: 0 }];

  const sorted = [...notes].sort((a, b) => a.startOffset - b.startOffset);
  const segments: TextSegment[] = [];
  let cursor = 0;

  for (const note of sorted) {
    if (note.startOffset < cursor) continue;
    if (note.startOffset > cursor) {
      segments.push({
        text: content.slice(cursor, note.startOffset),
        offset: cursor,
      });
    }
    segments.push({
      text: content.slice(note.startOffset, note.endOffset),
      offset: note.startOffset,
      noteId: note.id,
      color: note.color,
    });
    cursor = note.endOffset;
  }

  if (cursor < content.length) {
    segments.push({ text: content.slice(cursor), offset: cursor });
  }

  return segments;
}

// Map relationType to Spanish labels
const RELATION_TYPE_LABELS: Record<string, string> = {
  reference: "Referencia",
  "cross-reference": "Referencia cruzada",
  amendment: "Reforma",
  supplement: "Complemento",
  exception: "Excepción",
  definition: "Definición",
  procedure: "Procedimiento",
  penalty: "Sanción",
  requirement: "Requisito",
  delegation: "Delegación",
};

export function translateRelationType(relationType: string): string {
  return (
    RELATION_TYPE_LABELS[relationType.toLowerCase()] ||
    relationType.charAt(0).toUpperCase() + relationType.slice(1)
  );
}
