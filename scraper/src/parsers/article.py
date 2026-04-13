"""
Article number normalization for Mexican legal codes.

Handles:
  - Simple: "1", "42", "358"
  - With suffix: "320 bis", "320 ter", "320 quater"
  - Compound: "135 bis 1", "135 bis 2" (suffix + sub-number)
  - With dash: "16-A", "16-B"
  - Transitional: "TRANSITORIO 1"
"""

import re


# Known article suffixes in Mexican legal codes
SUFFIXES = {
    "bis", "ter", "quater", "quinquies", "quinqies",
    "sexies", "sexties", "sextus", "septies", "octies",
}

_MULTI_SPACE = re.compile(r"\s+")
_ORDINAL_RE = re.compile(r"(\d+)o\.?")


def normalize_article_num(raw: str) -> str:
    """
    Normalize article number to canonical form.

    "320 BIS" -> "320 bis"
    "320  bis" -> "320 bis"
    "135 BIS 1" -> "135 bis 1"
    "175 QUINQUIES" -> "175 quinquies"
    " 42 " -> "42"
    "TRANSITORIO 1" -> "TRANSITORIO 1"
    "1o" -> "1"  (federal ordinal format)
    "3o. Bis" -> "3 bis"  (federal ordinal with suffix)
    """
    cleaned = _MULTI_SPACE.sub(" ", raw.strip())

    # Strip ordinal suffix used in federal codes: "1o" -> "1", "3o." -> "3"
    cleaned = _ORDINAL_RE.sub(r"\1", cleaned)
    cleaned = _MULTI_SPACE.sub(" ", cleaned).strip()

    parts = cleaned.split()
    if len(parts) >= 2:
        # Check if second part is a known suffix
        if parts[1].lower() in SUFFIXES:
            # Rebuild: number + lowercase suffix + any remaining parts
            suffix = parts[1].lower()
            rest = " ".join(parts[2:])
            result = f"{parts[0]} {suffix}"
            if rest:
                result += f" {rest}"
            return result

    return cleaned


def sort_key(article_num: str) -> tuple[int, str]:
    """
    Create a sortable key for article numbers.
    "1" -> (1, ""), "320 bis" -> (320, "bis"), "135 bis 1" -> (135, "bis 1")
    "TRANSITORIO 1" -> (999999, "TRANSITORIO 1")
    """
    parts = article_num.split(" ", 1)
    try:
        num = int(parts[0])
        suffix = parts[1] if len(parts) > 1 else ""
        return (num, suffix)
    except ValueError:
        return (999999, article_num)
