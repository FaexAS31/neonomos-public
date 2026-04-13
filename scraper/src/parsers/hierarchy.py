"""
Detects book/title/chapter hierarchy markers in legal text.

Mexican legal codes follow this hierarchy:
  LIBRO (PRIMERO|SEGUNDO|...)
    TITULO (I|II|III|...) - [Description]
      CAPITULO (I|II|III|...) - [Description]
        SECCION (Primera|Segunda|...)
          ARTICULO N.-

Must produce strings that EXACTLY match the existing seed.ts output:
  book:    "Libro Primero" | "Libro Segundo" | ...
  title:   "Título I" | "Título I - De las Penas" | ...
  chapter: "Capítulo I" | "Capítulo II - Aplicación de la Ley Penal" | ...

The hierarchy.ts tree builder in the Next.js app uses exact string equality,
so consistency is critical.

Two modes:
1. Text-based parsing: Parse hierarchy from full legal text (like seed.ts)
2. Mapping-based: Use a pre-defined YAML mapping (for sources without hierarchy info)
"""

import re
from dataclasses import dataclass, field
from pathlib import Path

import yaml


# Full Roman numeral support: I through MMMCMXCIX (1-3999)
_ROMAN_RE = re.compile(r"^(?:M{0,3})(?:CM|CD|D?C{0,3})(?:XC|XL|L?X{0,3})(?:IX|IV|V?I{0,3})$")
_STOPWORDS = {"de", "del", "la", "las", "los", "el", "en", "y", "a", "al", "por", "para", "con", "su", "sus"}


def _title_case(text: str) -> str:
    """Convert hierarchy text to Title Case, preserving Roman numerals and stopwords.

    'PRIMERO - DE LAS PENAS' → 'Primero - De las Penas'
    'I - DE LAS GARANTIAS INDIVIDUALES' → 'I - De las Garantias Individuales'
    """
    if not text:
        return text

    words = text.split()
    result = []
    for i, word in enumerate(words):
        clean = word.strip(".,;:()-")
        # Preserve Roman numerals
        if _ROMAN_RE.match(clean):
            result.append(word)
        # Preserve separators
        elif word == "-":
            result.append(word)
        # First word or after separator: always capitalize
        elif i == 0 or (i > 0 and words[i - 1] == "-"):
            result.append(word.capitalize())
        # Stopwords: lowercase
        elif clean.lower() in _STOPWORDS:
            result.append(word.lower())
        # Normal word: capitalize
        else:
            result.append(word.capitalize())

    return " ".join(result)


# Hierarchy regexes anchored with $ to prevent matching mid-line content.
# LIBRO requires an ordinal (PRIMERO, SEGUNDO, etc.) or Roman numeral.
BOOK_RE = re.compile(r"^LIBRO\s+(PRIMERO|SEGUNDO|TERCERO|CUARTO|QUINTO|SEXTO|S[ÉE]PTIMO|OCTAVO|NOVENO|D[ÉE]CIMO|(?:X{0,3}(?:IX|IV|V?I{0,3}))\b.*)$", re.IGNORECASE)
TITLE_RE = re.compile(r"^T[ÍI]TULO\s+(.+)$", re.IGNORECASE)
CHAPTER_RE = re.compile(r"^CAP[ÍI]TULO\s+(.+)$", re.IGNORECASE)
ARTICLE_RE = re.compile(r"^ART[ÍI]CULO\s+(\d+[\w\s-]*?)[.\s-]+", re.IGNORECASE)


@dataclass
class HierarchyState:
    """Current position in the legal code hierarchy."""

    book: str = "Libro Primero"
    title: str = "Título I"
    chapter: str = "Capítulo I"


class HierarchyTracker:
    """
    Stateful tracker that maintains the current position in the
    book/title/chapter hierarchy as text lines are processed sequentially.
    Matches seed.ts behavior exactly.
    """

    def __init__(self):
        self.state = HierarchyState()

    def process_line(self, line: str) -> str | None:
        """
        Process a line and update state.
        Returns 'book', 'title', 'chapter', 'article', or None.
        """
        trimmed = line.strip()
        if not trimmed:
            return None

        book_match = BOOK_RE.match(trimmed)
        if book_match:
            self.state.book = f"Libro {_title_case(book_match.group(1).strip())}"
            return "book"

        title_match = TITLE_RE.match(trimmed)
        if title_match:
            self.state.title = f"Título {_title_case(title_match.group(1).strip())}"
            return "title"

        chapter_match = CHAPTER_RE.match(trimmed)
        if chapter_match:
            self.state.chapter = f"Capítulo {_title_case(chapter_match.group(1).strip())}"
            return "chapter"

        article_match = ARTICLE_RE.match(trimmed)
        if article_match:
            return "article"

        return None

    def get_state(self) -> HierarchyState:
        return HierarchyState(
            book=self.state.book,
            title=self.state.title,
            chapter=self.state.chapter,
        )


@dataclass
class HierarchyRange:
    """Maps an article number range to its hierarchy position."""

    start: int
    end: int
    book: str
    title: str
    chapter: str


@dataclass
class HierarchyMapping:
    """Pre-defined hierarchy mapping for a legal code."""

    code_id: str
    ranges: list[HierarchyRange] = field(default_factory=list)

    def get_hierarchy(self, article_num: str) -> HierarchyState:
        """Look up hierarchy for a given article number."""
        # Extract the numeric part
        try:
            num = int(article_num.split()[0])
        except (ValueError, IndexError):
            # Transitional articles or non-numeric: use last known range
            if self.ranges:
                last = self.ranges[-1]
                return HierarchyState(
                    book=last.book, title=last.title, chapter=last.chapter
                )
            return HierarchyState()

        for r in self.ranges:
            if r.start <= num <= r.end:
                return HierarchyState(
                    book=r.book, title=r.title, chapter=r.chapter
                )

        # Fallback: use last range
        if self.ranges:
            last = self.ranges[-1]
            return HierarchyState(
                book=last.book, title=last.title, chapter=last.chapter
            )
        return HierarchyState()


def load_hierarchy_mapping(yaml_path: Path) -> HierarchyMapping:
    """Load a hierarchy mapping from a YAML file."""
    with open(yaml_path) as f:
        data = yaml.safe_load(f)

    ranges = []
    for entry in data.get("ranges", []):
        ranges.append(
            HierarchyRange(
                start=entry["start"],
                end=entry["end"],
                book=entry["book"],
                title=entry["title"],
                chapter=entry["chapter"],
            )
        )

    return HierarchyMapping(code_id=data["code_id"], ranges=ranges)
