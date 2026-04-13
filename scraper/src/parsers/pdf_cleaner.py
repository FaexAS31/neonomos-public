"""
Cleaning utilities for PDF-extracted text from Mexican legal documents.

Handles common artifacts:
  - Repeated page headers/footers
  - Page numbers ("1 de 351", "Página 5")
  - Hyphenated words split across lines
  - Extra whitespace from column extraction
  - Reform date lines at bottom of pages
"""

import re
from collections import Counter
from pathlib import Path

import yaml


# Default acronyms if config file not found
_DEFAULT_ACRONYMS = {
    "DOF", "CPEUM", "LFT", "SJF", "SCJN", "CIDH", "CADH",
    "IMSS", "ISSSTE", "INFONAVIT", "SAT", "PGR", "FGR",
    "LFTSE", "LGRA", "NOM", "SHCP", "SEGOB", "SEP",
    "CONAGUA", "SEMARNAT", "CFE", "PEMEX", "IVA", "ISR",
    "IEPS", "RFC", "CURP", "INE", "INAI", "COFECE",
    "PROFECO", "CONDUSEF", "CONSAR", "CNBV", "CNDH",
    "ONU", "OEA", "OIT", "TLCAN", "TMEC",
    "SEDENA", "INEGI", "BANXICO", "CONAFOR", "CONANP",
    "CENACE", "CRE", "ASEA", "CONACYT", "CONAHCYT",
    "ISSSFAM", "DIF", "SIPINNA", "SIPINA", "FONACOT",
}

_acronyms_cache: set[str] | None = None


def _load_acronyms() -> set[str]:
    """Load acronyms from YAML config, falling back to defaults."""
    global _acronyms_cache
    if _acronyms_cache is not None:
        return _acronyms_cache

    config_path = Path(__file__).parent.parent / "config" / "acronyms.yaml"
    if config_path.exists():
        with open(config_path) as f:
            data = yaml.safe_load(f)
            _acronyms_cache = set(data.get("acronyms", []))
            return _acronyms_cache

    _acronyms_cache = _DEFAULT_ACRONYMS
    return _acronyms_cache


# Page number patterns
_PAGE_NUM_RE = re.compile(
    r"^\s*(?:\d+\s+de\s+\d+|\d+)\s*$", re.MULTILINE
)

# Reform date footer (federal PDFs)
_REFORM_FOOTER_RE = re.compile(
    r"^\s*[ÚU]ltima\s+[Rr]eforma\s+publicada\s+DOF\s+\d{1,2}[-/]\d{1,2}[-/]\d{2,4}\s*$",
    re.MULTILINE,
)

# Hyphenated word across lines: "respon-\nsabilidad" -> "responsabilidad"
_HYPHEN_SPLIT_RE = re.compile(r"(\w)-\n(\w)")

# Multiple blank lines
_MULTI_BLANK_RE = re.compile(r"\n{3,}")


def strip_page_artifacts(text: str) -> str:
    """Remove page numbers and reform date footers."""
    text = _PAGE_NUM_RE.sub("", text)
    text = _REFORM_FOOTER_RE.sub("", text)
    return text


def strip_repeated_headers(text: str, min_occurrences: int = 5) -> str:
    """
    Detect and remove lines that repeat across many pages (likely headers/footers).
    A line appearing 5+ times and being short (<120 chars) is considered a header.
    Threshold raised from 3 to avoid stripping legal principles that appear
    in multiple articles (e.g., "Se impondrá prisión de...").
    """
    lines = text.split("\n")
    line_counts: Counter[str] = Counter()

    for line in lines:
        stripped = line.strip()
        if stripped and len(stripped) < 120:
            line_counts[stripped] += 1

    # Lines appearing in many "pages" are headers/footers
    header_lines = {
        line for line, count in line_counts.items()
        if count >= min_occurrences
    }

    if not header_lines:
        return text

    filtered = [
        line for line in lines
        if line.strip() not in header_lines
    ]
    return "\n".join(filtered)


def merge_hyphenated_words(text: str) -> str:
    """Fix words split across lines with hyphens."""
    return _HYPHEN_SPLIT_RE.sub(r"\1\2", text)


def normalize_pdf_whitespace(text: str) -> str:
    """Collapse extra blank lines, normalize spacing."""
    text = _MULTI_BLANK_RE.sub("\n\n", text)
    # Collapse multiple spaces within lines (but preserve newlines)
    lines = text.split("\n")
    lines = [re.sub(r"  +", " ", line) for line in lines]
    return "\n".join(lines).strip()


def normalize_case(text: str) -> str:
    """Normalize ALL-CAPS text to sentence case while preserving legal integrity.

    Rules:
    - Lines that are ALL CAPS → convert to sentence case
    - Preserve known uppercase acronyms (DOF, CPEUM, LFT, SJF, SCJN, etc.)
    - Preserve Roman numerals (I, II, III, IV, V, etc.)
    - Preserve fraction labels (I., II., a), b), etc.)
    - Don't touch lines that are already mixed case
    """
    # Hierarchy markers — handled by the hierarchy parser, don't touch
    hierarchy_re = re.compile(
        r"^\s*(?:LIBRO|TITULO|TÍTULO|CAPITULO|CAPÍTULO|ARTICULO|ARTÍCULO|SECCION|SECCIÓN|TRANSITORIOS?)\b",
        re.IGNORECASE,
    )

    # Known acronyms and abbreviations to preserve.
    # Loaded from YAML config if available, otherwise uses this default set.
    acronyms = _load_acronyms()

    # Full Roman numeral pattern (I through MMMCMXCIX, supports L/C/D/M)
    roman_re = re.compile(r"^(?:M{0,3})(?:CM|CD|D?C{0,3})(?:XC|XL|L?X{0,3})(?:IX|IV|V?I{0,3})$")

    def is_all_caps(line: str) -> bool:
        """Check if a line is predominantly uppercase."""
        alpha = [c for c in line if c.isalpha()]
        if len(alpha) < 4:
            return False
        upper_ratio = sum(1 for c in alpha if c.isupper()) / len(alpha)
        return upper_ratio > 0.8

    def sentence_case_word(word: str, is_first: bool) -> str:
        """Convert a single word, preserving acronyms and Roman numerals."""
        clean = word.strip(".,;:()-")

        # Preserve acronyms
        if clean.upper() in acronyms:
            return word.replace(clean, clean.upper())

        # Preserve Roman numerals
        if roman_re.match(clean):
            return word

        # Preserve fraction labels like "I.", "II.", "a)", "b)"
        if re.match(r"^[IVXLCDM]+[.)]+$", word) or re.match(r"^[a-z][.)]$", word.lower()):
            return word

        # First word of sentence → capitalize
        if is_first:
            return word[0].upper() + word[1:].lower() if len(word) > 1 else word.upper()

        return word.lower()

    lines = text.split("\n")
    result = []

    for line in lines:
        stripped = line.strip()
        if not stripped or not is_all_caps(stripped):
            result.append(line)
            continue

        # Don't touch hierarchy markers — the hierarchy parser handles them
        if hierarchy_re.match(stripped):
            result.append(line)
            continue

        words = stripped.split()
        new_words = []
        is_sentence_start = True

        for w in words:
            new_words.append(sentence_case_word(w, is_sentence_start))
            # Next word starts a sentence if current ends with . or :
            is_sentence_start = w.endswith((".",":",";",".-"))

        result.append(" ".join(new_words))

    return "\n".join(result)


def clean_pdf_text(text: str) -> str:
    """Full cleaning pipeline for PDF-extracted legal text."""
    text = strip_page_artifacts(text)
    text = strip_repeated_headers(text)
    text = merge_hyphenated_words(text)
    text = normalize_case(text)
    text = normalize_pdf_whitespace(text)
    return text
