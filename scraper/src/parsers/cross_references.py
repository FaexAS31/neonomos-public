"""
Extract cross-references between articles.

Must match the existing patterns from seed.ts (lines 132-136):
  - /art[ií]culo\\s+(\\d+[\\w-]*)/gi
  - /art\\.\\s*(\\d+[\\w-]*)/gi
  - /art[ií]culos?\\s+(\\d+[\\w-]*)\\s*(?:y|,|al)\\s*(\\d+[\\w-]*)/gi

Enhanced patterns for the scraper:
  - Enumerated lists: "articulos 150, 167, 169, 199 Bis, 289 y 302"
  - Range references: "articulos 10 al 25"
  - Fraction skip: "fraccion VI" intercalated in lists are ignored
  - Self-code: "de este Código" / "de la presente Ley" (intra-code)
  - Code cross-references: "del Codigo Civil" (cross-code)
"""

import re

from src.models.article import ParsedArticle
from src.models.diff import CrossReference
from src.parsers.article import normalize_article_num

# ── Regex safety notes ──────────────────────────────────────────────
# All patterns in this module are designed to run in linear or near-linear
# time on adversarial input.  Rules followed:
#   1. No nested unbounded quantifiers  (e.g. (…*)*  or  (…+)+ )
#   2. Every repetition is bounded or anchored by a required literal
#   3. Optional groups never overlap with surrounding quantifiers
#   4. ENUMERATED_BLOCK outer loop capped at {0,50} articles
# Any future edits MUST preserve these invariants.
# ────────────────────────────────────────────────────────────────────

# Suffix tokens used in article numbers (bis, ter, quater, etc.)
# Safe: outer `?` wraps a literal-word alternation — no nesting, linear.
_SUFFIX_PATTERN = r"(?:\s+(?:bis|ter|quater|quinquies|quinqies|sexies|sexties|sextus|septies|octies)(?:\s+\d+)?)?"

# Intra-code patterns (references within the same code)
# Safe: \s+ then \d+ then bounded suffix — linear.
SINGLE_REF = re.compile(
    rf"art[ií]culo\s+(\d+{_SUFFIX_PATTERN})", re.IGNORECASE
)
ABBREVIATED_REF = re.compile(
    rf"art\.\s*(\d+{_SUFFIX_PATTERN})", re.IGNORECASE
)

# ── ENUMERATED_BLOCK ────────────────────────────────────────────────
# Matches: "artículos 150, 167, fracción VI, 169, 199 Bis, 289 y 302"
#
# Structure (each line = required for the loop to advance):
#   anchor:    "artículo(s) "  (literal, no backtrack)
#   first_num: \d+ suffix?     (required digit, bounded suffix)
#   loop {0,50}:
#     separator: one of  ,  &  y  e  al   (REQUIRED literal — loop can't
#                spin without consuming a separator)
#     fracción?: ONE optional intercalated "fracción IV, V" block
#                with sub-list capped at {0,5} items
#     next_num:  \d+ suffix?   (REQUIRED digit — loop can't advance
#                without consuming at least one digit)
#
# Backtracking analysis:
#   Input "artículo 1, fracción V de la presente Ley":
#     - Matches "artículo 1"
#     - Loop tries:  separator ","  →  fracción "fracción V"  →
#       needs \d+ but finds "de" → fails → backtracks fracción →
#       needs \d+ but finds "fracción" → fails → loop exits with 0 iters
#     - Total: O(n) character scans, zero exponential paths
#
# Cap: {0,50} ensures no more than 50 enumerated articles per reference.
# Legal enumerations rarely exceed 30; 50 is generous.
# ────────────────────────────────────────────────────────────────────
# Separator between enumerated items. `, y ` listed first (longest match)
# so "420, y 420 Bis" consumes the comma+y as one token.
# Safe: every alternative requires a literal anchor (, & y e al).
_SEPARATOR = r"(?:\s*,\s+y\s+|\s*[,&]\s+|\s+y\s+|\s+e\s+|\s+al\s+)"

# Matches an intercalated fracción block like "fracción VI" or
# "fracciones I, II, III y V".  Sub-items bounded {0,10}, uses
# both comma and "y" as sub-separators for roman numerals.
# Safe: no nested unbounded quantifiers; literal keyword anchor.
_FRACCION_BLOCK = (
    r"(?:fracc[ií][oó]n|inciso|parte|p[aá]rrafo)(?:es)?"
    r"\s+[A-Za-z0-9]+"
    r"(?:(?:\s*,\s*|\s+y\s+)[A-Za-z0-9]+){0,10}"
)

# Loop body: SEPARATOR (FRACCION SEPARATOR)? \d+ SUFFIX?
# If a fracción appears between two article numbers, it needs its own
# separator afterward (e.g. "420, fracciones I y V, y 420 Bis").
# The (FRACCION SEPARATOR)? group is atomic at the `?` level — either
# both match or neither does, so no exponential backtracking.
ENUMERATED_BLOCK = re.compile(
    r"art[ií]culos?\s+"
    r"("
    r"\d+" + _SUFFIX_PATTERN +
    r"(?:"
    + _SEPARATOR
    + r"(?:" + _FRACCION_BLOCK + _SEPARATOR + r")?"
    + r"\d+" + _SUFFIX_PATTERN
    + r"){0,50}"
    r")",
    re.IGNORECASE,
)

# Extracts individual article numbers from a captured enumerated block
# Safe: \b anchors + bounded suffix — linear.
ARTICLE_NUM_IN_LIST = re.compile(
    rf"\b(\d+{_SUFFIX_PATTERN})\b",
    re.IGNORECASE,
)

# Detects "X al Y" range pattern within an enumerated block
RANGE_RE = re.compile(r"(\d+)\s+al\s+(\d+)", re.IGNORECASE)


def _expand_range_nums(block: str) -> list[str]:
    """Expand 'X al Y' ranges into individual article numbers.

    'artículos 10 al 15' → ['10', '11', '12', '13', '14', '15']
    Cap at 200 to handle large code chapters. Ranges exceeding cap are logged.
    """
    expanded: list[str] = []
    for m in RANGE_RE.finditer(block):
        start, end = int(m.group(1)), int(m.group(2))
        span = end - start
        if start < end and span <= 200:
            expanded.extend(str(n) for n in range(start, end + 1))
        elif start < end:
            # Log but don't expand excessively large ranges
            from src.utils.logging import get_logger
            _log = get_logger(__name__)
            _log.warning(
                "range_exceeds_cap",
                start=start,
                end=end,
                span=span,
                cap=200,
            )
    return expanded

# Self-code reference: "de este Código", "de la presente Ley", etc.
# Confirms the reference is intra-code (target_code_id = None, the default)
SELF_CODE_RE = re.compile(
    r"(?:de\s+(?:este|la\s+presente|el\s+presente)\s+(?:C[oó]digo|Ley|Ordenamiento))",
    re.IGNORECASE,
)

# Cross-code pattern
CROSS_CODE_RE = re.compile(
    r"(?:del|en\s+el)\s+C[oó]digo\s+(Penal|Civil|de\s+Procedimientos\s+\w+)",
    re.IGNORECASE,
)

# Self-reference article number pattern
SELF_REF_RE = re.compile(r"(?:presente|este|mismo)\s+art[ií]culo", re.IGNORECASE)

# Context window size (chars around reference for context snippet)
CONTEXT_WINDOW = 30

# Category classification patterns (matched against surrounding context)
CATEGORY_PATTERNS = [
    ("sancion", re.compile(
        r"sanci[oó]n|pena\b|multa|castigo|prisi[oó]n|arresto|reclusi[oó]n|inhabilitaci[oó]n",
        re.IGNORECASE,
    )),
    ("procedimiento", re.compile(
        r"procedimiento|recurso|juicio|instancia|apelaci[oó]n|demanda|audiencia|notificaci[oó]n|t[eé]rmino",
        re.IGNORECASE,
    )),
    ("definicion", re.compile(
        r"se\s+entiende|para\s+(?:los\s+)?efectos|conforme\s+(?:a\s+)?lo|concepto\s+de|definici[oó]n",
        re.IGNORECASE,
    )),
    ("dependencia", re.compile(
        r"requisito|condici[oó]n|previsto|establecido|se[nñ]alado|dispuesto|ordenado",
        re.IGNORECASE,
    )),
]


def _classify_category(context: str) -> str:
    """Classify a cross-reference category based on surrounding context text."""
    for category, pattern in CATEGORY_PATTERNS:
        if pattern.search(context):
            return category
    return "remision"


def _detect_cross_code_target(content: str, match_pos: int) -> str | None:
    """Check if an article reference is preceded by a cross-code indicator.

    Scans the 80 characters before the match position for patterns like
    "del Código Penal" or "en el Código Civil". Returns a normalized
    code hint string (e.g., "codigo_penal") or None for intra-code refs.
    """
    window_start = max(0, match_pos - 80)
    before_text = content[window_start:match_pos]
    cross_match = CROSS_CODE_RE.search(before_text)
    if not cross_match:
        return None
    # Normalize: "Penal" -> "codigo_penal", "de Procedimientos Civiles" -> "codigo_de_procedimientos_civiles"
    code_name = cross_match.group(1).strip().lower()
    return f"codigo_{code_name.replace(' ', '_')}"


# Well-known cross-code aliases (maps hint to code_id used in DB)
_CROSS_CODE_ALIASES: dict[str, str] = {
    "codigo_penal": "codigo_penal_federal",
    "codigo_civil": "codigo_civil_federal",
    "codigo_de_procedimientos_penales": "codigo_nacional_de_procedimientos_penales",
    "codigo_de_procedimientos_civiles": "codigo_nacional_de_procedimientos_civiles_y_familiares",
    "codigo_de_comercio": "codigo_de_comercio",
    "codigo_fiscal": "codigo_fiscal_de_la_federacion",
}


def extract_cross_references(
    article: ParsedArticle,
    known_article_nums: set[str],
    all_code_articles: dict[str, set[str]] | None = None,
) -> list[CrossReference]:
    """
    Extract all article references from the article content.
    Only returns references to articles that exist in known_article_nums
    (for intra-code) or all_code_articles (for cross-code).
    Matches existing seed.ts behavior (context window).

    Args:
        all_code_articles: Optional mapping of code_id -> set of article_nums
            for cross-code reference validation. If None, cross-code refs
            are still detected but not validated against existing articles.
    """
    refs: list[CrossReference] = []
    seen: set[tuple[str | None, str]] = set()  # (target_code_id, target_num)
    content = article.content

    def _try_add_ref(
        match: re.Match, target_num: str, target_code_id: str | None = None
    ) -> None:
        """Helper to add a cross-reference if valid and not duplicated."""
        key = (target_code_id, target_num)
        if key in seen:
            return
        if target_num == article.article_num and target_code_id is None:
            return  # Skip intra-code self-references

        # Validate target exists
        if target_code_id:
            if all_code_articles and target_code_id in all_code_articles:
                if target_num not in all_code_articles[target_code_id]:
                    return
            # If all_code_articles not provided, still emit the ref (unvalidated)
        else:
            if target_num not in known_article_nums:
                return

        seen.add(key)

        start = max(0, match.start() - CONTEXT_WINDOW)
        end = min(len(content), match.end() + CONTEXT_WINDOW)
        ctx = content[start:end].strip()

        refs.append(
            CrossReference(
                source_article_num=article.article_num,
                target_article_num=target_num,
                context=ctx,
                target_code_id=target_code_id,
                category=_classify_category(ctx),
            )
        )

    # Single article references
    for match in SINGLE_REF.finditer(content):
        target_num = normalize_article_num(match.group(1))
        cross_code_hint = _detect_cross_code_target(content, match.start())
        target_code_id = _CROSS_CODE_ALIASES.get(cross_code_hint) if cross_code_hint else None
        _try_add_ref(match, target_num, target_code_id)

    # Abbreviated references (art. N)
    for match in ABBREVIATED_REF.finditer(content):
        target_num = normalize_article_num(match.group(1))
        cross_code_hint = _detect_cross_code_target(content, match.start())
        target_code_id = _CROSS_CODE_ALIASES.get(cross_code_hint) if cross_code_hint else None
        _try_add_ref(match, target_num, target_code_id)

    # Enumerated list references (artículos 150, 167, 169, 199 Bis, 289...)
    for match in ENUMERATED_BLOCK.finditer(content):
        block = match.group(1)
        cross_code_hint = _detect_cross_code_target(content, match.start())
        target_code_id = _CROSS_CODE_ALIASES.get(cross_code_hint) if cross_code_hint else None

        # Extract explicitly mentioned numbers
        for num_match in ARTICLE_NUM_IN_LIST.finditer(block):
            target_num = normalize_article_num(num_match.group(1))
            _try_add_ref(match, target_num, target_code_id)

        # Expand "X al Y" ranges to include intermediate articles
        for range_num in _expand_range_nums(block):
            target_num = normalize_article_num(range_num)
            _try_add_ref(match, target_num, target_code_id)

    return refs
