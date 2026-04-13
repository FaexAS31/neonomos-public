"""
Data models for jurisprudence (SCJN tesis) and CIDH cases.
"""

import hashlib
from dataclasses import dataclass, field
from datetime import date


@dataclass
class RawTesis:
    """Raw tesis data as scraped from SJF."""

    registro_digital: str
    tipo: str  # 'jurisprudencia' | 'tesis_aislada'
    epoca: str
    instancia: str
    materia: list[str]
    tesis_num: str
    rubro: str
    texto: str
    precedentes: str = ""
    source_url: str = ""


@dataclass
class ParsedTesis:
    """Tesis ready for DB insertion."""

    registro_digital: str
    tipo: str
    epoca: str
    instancia: str
    materia: list[str]
    tesis_num: str
    rubro: str
    texto: str
    precedentes: str = ""
    source_url: str = ""
    content_hash: str = ""
    embedding: list[float] = field(default_factory=list)

    def __post_init__(self):
        if not self.content_hash:
            self.content_hash = hashlib.sha256(
                self.texto.encode("utf-8")
            ).hexdigest()

    @property
    def embedding_text(self) -> str:
        """Text for embedding generation."""
        return f"{self.rubro}. {self.texto[:2000]}"


@dataclass
class RawCidhCase:
    """Raw CIDH case data as scraped from corteidh.or.cr."""

    ficha_id: str
    case_name: str
    country: str
    sentence_date: str  # raw date string from HTML
    source_url: str
    pdf_url: str = ""


@dataclass
class ParsedCidhCase:
    """CIDH case ready for DB insertion."""

    case_name: str
    case_number: str | None
    country: str
    decision_date: date | None
    case_type: str  # 'sentencia' | 'opinion_consultiva' | 'medidas_provisionales'
    summary: str
    full_text: str
    source_url: str
    content_hash: str = ""
    embedding: list[float] = field(default_factory=list)

    def __post_init__(self):
        if not self.content_hash:
            hash_input = f"{self.case_name}:{self.full_text[:5000]}"
            self.content_hash = hashlib.sha256(
                hash_input.encode("utf-8")
            ).hexdigest()

    @property
    def embedding_text(self) -> str:
        """Text for embedding generation — use summary, not full text."""
        summary_part = self.summary[:1500] if self.summary else ""
        return f"{self.case_name}. {summary_part}"
