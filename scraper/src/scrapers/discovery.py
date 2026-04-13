"""
Auto-discovery of available laws from official government index pages.

Discovers laws from:
  - congresobc.gob.mx: 165+ Baja California state laws
  - diputados.gob.mx: 296+ federal laws
  - diputados.gob.mx/LeyesBiblio/regla.htm: 137+ federal reglamentos
  - tijuana.gob.mx: Tijuana municipal norms (Gaceta Municipal)

Generates YAML config files with stable code_ids for each discovered law.
"""

import re
import unicodedata
from dataclasses import dataclass
from urllib.parse import unquote, urljoin

from bs4 import BeautifulSoup

from src.utils.http import HttpClient
from src.utils.logging import get_logger

log = get_logger(__name__)

CONGRESO_BC_INDEX = "https://www.congresobc.gob.mx/Trabajolegislativo/Leyes"
CONGRESO_BC_BASE = "https://www.congresobc.gob.mx/"
DIPUTADOS_INDEX = "https://www.diputados.gob.mx/LeyesBiblio/index.htm"
DIPUTADOS_PDF_BASE = "https://www.diputados.gob.mx/LeyesBiblio/pdf/"
REGLAMENTOS_INDEX = "https://www.diputados.gob.mx/LeyesBiblio/regla.htm"
REGLAMENTOS_BASE = "https://www.diputados.gob.mx/LeyesBiblio/"
TIJUANA_GACETA_URL = "https://www.tijuana.gob.mx/dependencias/Cabildo/gaceta_municipal.aspx"
TIJUANA_BASE = "https://www.tijuana.gob.mx/"
MEXICALI_REGLAMENTOS_URL = "http://www.mexicali.gob.mx/transparencia/pages/reglamentos-22ayunta.html"
MEXICALI_BASE = "http://www.mexicali.gob.mx/"
ROSARITO_REGLAMENTOS_URL = "http://www.rosarito.gob.mx/transparencia/ver/rto-portal-2021-art-81-i-reglamentos?seccion=1"
ROSARITO_BASE = "https://www.rosarito.gob.mx/"

# Extract date from CongresoBC PDF filename
_FILENAME_DATE_RE = re.compile(r"(\d{8})_")

# Extract date from "DOF DD/MM/YYYY" text
_DOF_DATE_RE = re.compile(r"DOF\s+(\d{1,2}/\d{1,2}/\d{4})")

# Clean law name: strip trailing "DOF dd/mm/yyyy" and "Nueva reforma" text
_NAME_DOF_SUFFIX_RE = re.compile(r"DOF\s+\d{1,2}/\d{1,2}/\d{4}.*$")
# Strip "(Antes "old name")" parentheticals
_ANTES_RE = re.compile(r'\(Antes\s*"[^"]*"\)', re.IGNORECASE)

# Tijuana document type keywords for filtering regulatory PDFs
_TIJUANA_DOC_TYPE_RE = re.compile(
    r"(REGLAMENTO|BANDO|MANUAL|ACUERDO|DICTAMEN|LINEAMIENTO)",
    re.IGNORECASE,
)


@dataclass
class DiscoveredLaw:
    """A law discovered from an official index page."""

    name: str
    pdf_url: str
    code_id: str
    code_type: str
    jurisdiction: str
    last_reform_date: str = ""


class LawDiscovery:
    """Discovers available laws from official government index pages."""

    def __init__(self, http: HttpClient):
        self.http = http

    async def discover_congreso_bc(self) -> list[DiscoveredLaw]:
        """Discover all BC state laws from congresobc.gob.mx.

        Page structure: HTML table where each row has:
          <tr>
            <td>LAW NAME</td>
            <td><a href="../Documentos/.../YYYYMMDD_FILE.PDF"></a></td>
            ...
          </tr>
        The anchor tags are empty — law names are in the first <td>.
        """
        log.info("discovering_congreso_bc", url=CONGRESO_BC_INDEX)
        response = await self.http.get(CONGRESO_BC_INDEX)
        soup = BeautifulSoup(response.text, "lxml")

        laws: list[DiscoveredLaw] = []
        for row in soup.find_all("tr"):
            cells = row.find_all("td")
            if len(cells) < 2:
                continue

            # Find PDF link in any cell
            pdf_link = None
            for cell in cells:
                for a_tag in cell.find_all("a", href=True):
                    href = a_tag["href"]
                    if href.upper().endswith(".PDF"):
                        pdf_link = href
                        break
                if pdf_link:
                    break

            if not pdf_link:
                continue

            # Law name is in the first cell
            name = cells[0].get_text(strip=True)
            if not name or len(name) < 10:
                continue

            pdf_url = urljoin(CONGRESO_BC_BASE, pdf_link)
            code_id = slugify_law_name(name, "bc")
            code_type = infer_code_type(name)

            # Extract reform date from filename
            reform_date = ""
            date_match = _FILENAME_DATE_RE.search(pdf_link)
            if date_match:
                d = date_match.group(1)
                reform_date = f"{d[:4]}-{d[4:6]}-{d[6:8]}"

            laws.append(
                DiscoveredLaw(
                    name=name,
                    pdf_url=pdf_url,
                    code_id=code_id,
                    code_type=code_type,
                    jurisdiction="bc",
                    last_reform_date=reform_date,
                )
            )

        # Deduplicate by code_id (some pages list laws twice)
        seen: dict[str, DiscoveredLaw] = {}
        for law in laws:
            if law.code_id not in seen:
                seen[law.code_id] = law

        result = list(seen.values())
        log.info("congreso_bc_discovered", count=len(result))
        return result

    async def discover_diputados(self) -> list[DiscoveredLaw]:
        """Discover all federal laws from diputados.gob.mx.

        Page structure: HTML table where each row has:
          <tr>
            <td>NUMBER</td>
            <td>LAW NAME (with nested <a> for reforms page)</td>
            <td>DOF DATE</td>
            <td><a href="pdf/CPEUM.pdf"><img .../></a></td>
          </tr>
        The law name is plain text in the second cell.
        The PDF link is an <a href="pdf/..."> (skip pdf_mov/ mobile versions).
        """
        log.info("discovering_diputados", url=DIPUTADOS_INDEX)
        response = await self.http.get(DIPUTADOS_INDEX)
        soup = BeautifulSoup(response.text, "lxml")

        laws: list[DiscoveredLaw] = []
        for row in soup.find_all("tr"):
            cells = row.find_all("td")
            if len(cells) < 4:
                continue

            # Law name is in the second cell (index 1)
            # Strip trailing "DOF dd/mm/yyyy" publication date that's concatenated
            name = cells[1].get_text(strip=True)
            name = _NAME_DOF_SUFFIX_RE.sub("", name).strip()
            name = _ANTES_RE.sub("", name).strip()
            # Also handle unclosed parenthetical at end
            name = re.sub(r'\(Antes\s*"[^"]*$', "", name).strip()
            if not name or len(name) < 5:
                continue

            # Find PDF link (skip pdf_mov/ mobile versions)
            pdf_link = None
            for a_tag in row.find_all("a", href=True):
                href = a_tag["href"]
                if href.startswith("pdf/") and href.lower().endswith(".pdf"):
                    pdf_link = href
                    break

            if not pdf_link:
                continue

            # Build full PDF URL
            filename = pdf_link.rsplit("/", 1)[-1]
            pdf_url = f"{DIPUTADOS_PDF_BASE}{filename}"

            # Use PDF filename abbreviation for code_id
            abbrev = filename.replace(".pdf", "").replace(".PDF", "").lower()
            code_id = f"{abbrev}_federal"
            code_type = infer_code_type(name)

            # Extract reform date from "Última Reforma" cell
            reform_date = ""
            if len(cells) >= 3:
                reform_text = cells[2].get_text(strip=True)
                date_match = _DOF_DATE_RE.search(reform_text)
                if date_match:
                    reform_date = date_match.group(1)

            laws.append(
                DiscoveredLaw(
                    name=name,
                    pdf_url=pdf_url,
                    code_id=code_id,
                    code_type=code_type,
                    jurisdiction="federal",
                    last_reform_date=reform_date,
                )
            )

        # Deduplicate
        seen: dict[str, DiscoveredLaw] = {}
        for law in laws:
            if law.code_id not in seen:
                seen[law.code_id] = law

        result = list(seen.values())
        log.info("diputados_discovered", count=len(result))
        return result

    async def discover_reglamentos(self) -> list[DiscoveredLaw]:
        """Discover all federal reglamentos from diputados.gob.mx/LeyesBiblio/regla.htm.

        Page structure: HTML table where each row has:
          <tr>
            <td>NUMBER</td>
            <td>REGULATION NAME</td>
            <td>DOF DATE</td>
            <td><a href="regley/Reg_*.pdf"><img .../></a> <a href="regley/Reg_*.doc">...</a></td>
          </tr>
        The regulation name is plain text in the second cell.
        The PDF link is an <a href="regley/..."> ending in .pdf.
        """
        log.info("discovering_reglamentos", url=REGLAMENTOS_INDEX)
        response = await self.http.get(REGLAMENTOS_INDEX)
        soup = BeautifulSoup(response.text, "lxml")

        laws: list[DiscoveredLaw] = []
        for row in soup.find_all("tr"):
            cells = row.find_all("td")
            if len(cells) < 4:
                continue

            # Regulation name is in the second cell (index 1)
            name = cells[1].get_text(strip=True)
            name = _NAME_DOF_SUFFIX_RE.sub("", name).strip()
            name = _ANTES_RE.sub("", name).strip()
            name = re.sub(r'\(Antes\s*"[^"]*$', "", name).strip()
            if not name or len(name) < 5:
                continue

            # Find PDF link (regley/Reg_*.pdf)
            pdf_link = None
            for a_tag in row.find_all("a", href=True):
                href = a_tag["href"]
                if href.startswith("regley/") and href.lower().endswith(".pdf"):
                    pdf_link = href
                    break

            if not pdf_link:
                continue

            # Build full PDF URL
            pdf_url = f"{REGLAMENTOS_BASE}{pdf_link}"

            # Use PDF filename abbreviation for code_id
            filename = pdf_link.rsplit("/", 1)[-1]
            abbrev = filename.replace(".pdf", "").replace(".PDF", "").lower()
            code_id = f"{abbrev}_federal"

            # Extract reform date from DOF cell
            reform_date = ""
            if len(cells) >= 3:
                reform_text = cells[2].get_text(strip=True)
                date_match = _DOF_DATE_RE.search(reform_text)
                if date_match:
                    reform_date = date_match.group(1)

            laws.append(
                DiscoveredLaw(
                    name=name,
                    pdf_url=pdf_url,
                    code_id=code_id,
                    code_type="reglamento",
                    jurisdiction="federal",
                    last_reform_date=reform_date,
                )
            )

        # Deduplicate
        seen: dict[str, DiscoveredLaw] = {}
        for law in laws:
            if law.code_id not in seen:
                seen[law.code_id] = law

        result = list(seen.values())
        log.info("reglamentos_discovered", count=len(result))
        return result

    async def discover_tijuana(self) -> list[DiscoveredLaw]:
        """Discover Tijuana municipal norms from the Gaceta Municipal.

        Page structure: HTML page with links to PDF documents.
        Each <a> tag points to a PDF with a filename like:
          REGLAMENTO_DE_TRANSITO.pdf
          BANDO_DE_POLICIA_Y_GOBIERNO.pdf
          ACUERDO_38_4.1_XXV_5 de Marzo de 2026.pdf

        Only regulatory documents are included (REGLAMENTO, BANDO, MANUAL, etc).
        ACUERDOs and DICTAMENEs are logged but excluded from discovery by default.
        """
        log.info("discovering_tijuana", url=TIJUANA_GACETA_URL)
        response = await self.http.get(TIJUANA_GACETA_URL)
        soup = BeautifulSoup(response.text, "lxml")

        laws: list[DiscoveredLaw] = []
        for a_tag in soup.find_all("a", href=True):
            href = a_tag["href"]
            if not href.upper().endswith(".PDF"):
                continue

            pdf_url = urljoin(TIJUANA_GACETA_URL, href)
            decoded_url = unquote(pdf_url)
            filename = decoded_url.rsplit("/", 1)[-1]

            # Only keep regulatory documents (skip acuerdos, dictamenes, etc.)
            doc_type_match = _TIJUANA_DOC_TYPE_RE.search(filename)
            if not doc_type_match:
                continue

            doc_type_keyword = doc_type_match.group(1).upper()

            # Skip individual acuerdos and dictamenes — they are session acts, not norms
            if doc_type_keyword in ("ACUERDO", "DICTAMEN"):
                continue

            # Derive a readable name from the filename
            name = self._tijuana_filename_to_name(filename)
            if not name or len(name) < 5:
                continue

            code_type = _infer_tijuana_code_type(doc_type_keyword)
            code_id = slugify_law_name(name, "tj")

            laws.append(
                DiscoveredLaw(
                    name=name,
                    pdf_url=pdf_url,
                    code_id=code_id,
                    code_type=code_type,
                    jurisdiction="municipal_tj",
                )
            )

        # Deduplicate by code_id
        seen: dict[str, DiscoveredLaw] = {}
        for law in laws:
            if law.code_id not in seen:
                seen[law.code_id] = law

        result = list(seen.values())
        log.info("tijuana_discovered", count=len(result))
        return result

    @staticmethod
    def _tijuana_filename_to_name(filename: str) -> str:
        """Convert a Tijuana PDF filename to a readable law name.

        'REGLAMENTO_DE_TRANSITO.pdf' -> 'Reglamento de Tránsito del Municipio de Tijuana'
        """
        # Remove extension
        name = re.sub(r"\.pdf$", "", filename, flags=re.IGNORECASE)
        # Replace underscores and %20 with spaces
        name = name.replace("_", " ").replace("%20", " ")
        # Remove date-like suffixes (e.g., "5 de Marzo de 2026")
        name = re.sub(r"\d{1,2}\s+de\s+\w+\s+de\s+\d{4}$", "", name).strip()
        # Clean up extra spaces
        name = re.sub(r"\s+", " ", name).strip()
        # Title case
        name = name.title()
        # Add municipality context if not present
        if "tijuana" not in name.lower() and "municipio" not in name.lower():
            name = f"{name} del Municipio de Tijuana"
        return name

    async def discover_mexicali(self) -> list[DiscoveredLaw]:
        """Discover Mexicali municipal reglamentos from mexicali.gob.mx.

        Page structure: HTML table with two columns per row:
          <td>Regulation name</td>
          <td><a href="../normatividad/reglamentos/pdf/FILE.pdf">download</a></td>
        """
        log.info("discovering_mexicali", url=MEXICALI_REGLAMENTOS_URL)
        response = await self.http.get(MEXICALI_REGLAMENTOS_URL)
        soup = BeautifulSoup(response.text, "lxml")

        laws: list[DiscoveredLaw] = []
        for a_tag in soup.find_all("a", href=True):
            href = a_tag["href"]
            if not href.upper().endswith(".PDF"):
                continue

            pdf_url = urljoin(MEXICALI_REGLAMENTOS_URL, href)
            decoded_url = unquote(pdf_url)
            filename = decoded_url.rsplit("/", 1)[-1]

            # Get the link text or parent text for the name
            name = a_tag.get_text(strip=True)
            if not name or len(name) < 5:
                # Try the parent <td> text
                parent_td = a_tag.find_parent("td")
                if parent_td:
                    # Look at the previous sibling td
                    prev_td = parent_td.find_previous_sibling("td")
                    if prev_td:
                        name = prev_td.get_text(strip=True)

            if not name or len(name) < 5:
                # Derive name from filename
                name = self._mexicali_filename_to_name(filename)

            if not name or len(name) < 5:
                continue

            code_type = _infer_municipal_code_type(name)
            code_id = slugify_law_name(name, "mxl")

            laws.append(
                DiscoveredLaw(
                    name=name,
                    pdf_url=pdf_url,
                    code_id=code_id,
                    code_type=code_type,
                    jurisdiction="municipal_mxl",
                )
            )

        # Deduplicate by code_id
        seen: dict[str, DiscoveredLaw] = {}
        for law in laws:
            if law.code_id not in seen:
                seen[law.code_id] = law

        result = list(seen.values())
        log.info("mexicali_discovered", count=len(result))
        return result

    @staticmethod
    def _mexicali_filename_to_name(filename: str) -> str:
        """Convert a Mexicali PDF filename to a readable name."""
        name = re.sub(r"\.pdf$", "", filename, flags=re.IGNORECASE)
        name = name.replace("%20", " ").replace("_", " ")
        name = re.sub(r"\s+", " ", name).strip()
        name = name.title()
        if "mexicali" not in name.lower() and "municipio" not in name.lower():
            name = f"{name} del Municipio de Mexicali"
        return name

    async def discover_rosarito(self) -> list[DiscoveredLaw]:
        """Discover Playas de Rosarito municipal reglamentos from rosarito.gob.mx.

        Page structure: HTML table (.fileTable) with PDF links at:
          /transparencia/archivo/DATE/FILENAME.pdf
        """
        log.info("discovering_rosarito", url=ROSARITO_REGLAMENTOS_URL)
        response = await self.http.get(ROSARITO_REGLAMENTOS_URL)
        soup = BeautifulSoup(response.text, "lxml")

        laws: list[DiscoveredLaw] = []
        for a_tag in soup.find_all("a", href=True):
            href = a_tag["href"]
            if not href.upper().endswith(".PDF"):
                continue

            pdf_url = urljoin(ROSARITO_REGLAMENTOS_URL, href)

            # Get the link text for the name
            name = a_tag.get_text(strip=True)
            if not name or len(name) < 5:
                continue

            # Skip non-regulatory documents
            name_upper = name.upper()
            if not any(kw in name_upper for kw in (
                "REGLAMENTO", "BANDO", "CÓDIGO", "CODIGO", "MANUAL", "LINEAMIENTO"
            )):
                continue

            code_type = _infer_municipal_code_type(name)
            code_id = slugify_law_name(name, "ros")

            laws.append(
                DiscoveredLaw(
                    name=name,
                    pdf_url=pdf_url,
                    code_id=code_id,
                    code_type=code_type,
                    jurisdiction="municipal_ros",
                )
            )

        # Deduplicate by code_id
        seen: dict[str, DiscoveredLaw] = {}
        for law in laws:
            if law.code_id not in seen:
                seen[law.code_id] = law

        result = list(seen.values())
        log.info("rosarito_discovered", count=len(result))
        return result

    @staticmethod
    def generate_yaml(laws: list[DiscoveredLaw], jurisdiction: str) -> str:
        """Generate YAML config string from discovered laws."""
        jurisdiction_names = {
            "bc": "Baja California",
            "federal": "Federal",
            "municipal_tj": "Tijuana Municipal",
            "municipal_mxl": "Mexicali Municipal",
            "municipal_ens": "Ensenada Municipal",
            "municipal_tec": "Tecate Municipal",
            "municipal_ros": "Playas de Rosarito Municipal",
            "municipal_sq": "San Quintín Municipal",
            "municipal_sf": "San Felipe Municipal",
        }
        source_map = {
            "bc": "congreso_bc",
            "federal": "diputados",
            "municipal_tj": "tijuana_muni",
            "municipal_mxl": "mexicali_muni",
            "municipal_ens": "ensenada_muni",
            "municipal_tec": "tecate_muni",
            "municipal_ros": "rosarito_muni",
            "municipal_sq": "san_quintin_muni",
            "municipal_sf": "san_felipe_muni",
        }
        state_name = jurisdiction_names.get(jurisdiction, jurisdiction)
        source = source_map.get(jurisdiction, jurisdiction)

        lines = [
            f'jurisdiction: {jurisdiction}',
            f'state_name: "{state_name}"',
            'codes:',
        ]

        for law in sorted(laws, key=lambda l: l.code_id):
            # Escape quotes in name for YAML safety
            safe_name = law.name.replace('"', '\\"')
            lines.append(f'  - code_id: "{law.code_id}"')
            lines.append(f'    name: "{safe_name}"')
            lines.append(f'    code_type: "{law.code_type}"')
            lines.append(f'    source: "{source}"')
            lines.append(f'    base_url: "{law.pdf_url}"')
            lines.append(f'    toc_url: ""')
            lines.append(f'    article_url_template: ""')
            lines.append(f'    pdf_url: "{law.pdf_url}"')
            lines.append(f'    expected_articles: 0')
            if law.last_reform_date:
                lines.append(f'    last_reform_date: "{law.last_reform_date}"')
            lines.append('')

        return "\n".join(lines)


def _infer_municipal_code_type(name: str) -> str:
    """Infer code_type from a municipal regulation name."""
    name_lower = name.lower()
    if "bando" in name_lower:
        return "bando"
    if "manual" in name_lower:
        return "manual_municipal"
    if "lineamiento" in name_lower:
        return "lineamiento_municipal"
    if "codigo" in name_lower or "código" in name_lower:
        return "codigo"
    return "reglamento_municipal"


def _infer_tijuana_code_type(doc_keyword: str) -> str:
    """Map a Tijuana document type keyword to a code_type value."""
    keyword_map = {
        "REGLAMENTO": "reglamento_municipal",
        "BANDO": "bando",
        "MANUAL": "manual_municipal",
        "LINEAMIENTO": "lineamiento_municipal",
    }
    return keyword_map.get(doc_keyword.upper(), "reglamento_municipal")


def slugify_law_name(name: str, jurisdiction: str) -> str:
    """
    Generate a stable code_id from a law name.
    'LEY ORGÁNICA DEL PODER JUDICIAL DEL ESTADO DE BAJA CALIFORNIA' -> 'ley_org_poder_judicial_bc'
    """
    # Normalize unicode
    text = unicodedata.normalize("NFD", name)
    text = "".join(c for c in text if unicodedata.category(c) != "Mn")
    text = text.lower()

    # Remove common filler phrases
    fillers = [
        "del estado libre y soberano de baja california",
        "del estado de baja california",
        "para el estado de baja california",
        "para el estado libre y soberano de baja california",
        "de baja california",
        "de los estados unidos mexicanos",
        "para la republica mexicana",
        "del municipio de tijuana",
        "del ayuntamiento de tijuana",
        "de tijuana",
        "del municipio de mexicali",
        "del ayuntamiento de mexicali",
        "para el municipio de mexicali",
        "para el gobierno municipal de mexicali",
        "de mexicali",
        "del municipio de ensenada",
        "para el municipio de ensenada",
        "de ensenada",
        "del municipio de tecate",
        "para el municipio de tecate",
        "de tecate",
        "del municipio de playas de rosarito",
        "para el municipio de playas de rosarito",
        "de playas de rosarito",
        "de rosarito",
        "del municipio de san quintin",
        "para el ayuntamiento de san quintin",
        "de san quintin",
        "del municipio de san felipe",
        "para el ayuntamiento de san felipe",
        "de san felipe",
        "del estado",
        "para el estado",
    ]
    for filler in fillers:
        text = text.replace(filler, "")

    # Remove articles and prepositions
    text = re.sub(r"\b(de|del|la|las|los|el|en|a|y|e|o|u|que|por|para|con|su|sus)\b", "", text)

    # Keep only alphanumeric, spaces, and commas (for roman numerals)
    text = re.sub(r"[^a-z0-9\s]", "", text)

    # Split into words, keep meaningful ones (>1 char) plus roman numerals
    _ROMAN = {"i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x"}
    words = [w for w in text.split() if len(w) > 1 or w in _ROMAN]

    # Limit to 6 words max for readability
    if len(words) > 6:
        words = words[:6]

    slug = "_".join(words)

    # Append jurisdiction suffix
    slug = f"{slug}_{jurisdiction}"

    return slug


def infer_code_type(name: str) -> str:
    """Infer code_type from law name keywords.

    Consolidated taxonomy:
      - reglamento: Reglamentos
      - codigo: Código Penal, Civil, Proc. Penales/Civiles, Fiscal, Comercio
      - constitucion: Constituciones
      - organica: Leyes Orgánicas
      - ley: Everything else (default)
    """
    name_lower = name.lower()

    # Reglamentos
    if "reglamento" in name_lower:
        return "reglamento"

    # Códigos
    if "codigo penal" in name_lower or "código penal" in name_lower:
        return "codigo"
    if "codigo civil" in name_lower or "código civil" in name_lower:
        return "codigo"
    if "procedimientos penales" in name_lower:
        return "codigo"
    if "procedimientos civiles" in name_lower:
        return "codigo"
    if ("codigo" in name_lower or "código" in name_lower) and (
        "fiscal" in name_lower
        or "comercio" in name_lower
        or "hacienda" in name_lower
    ):
        return "codigo"

    # Constituciones
    if "constitucion" in name_lower or "constitución" in name_lower:
        return "constitucion"

    # Leyes Orgánicas
    if "organica" in name_lower or "orgánica" in name_lower:
        return "organica"

    # Todo lo demás es ley
    return "ley"
