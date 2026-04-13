"""
Scraper for the Inter-American Court of Human Rights (Corte IDH).

Source: corteidh.or.cr
Strategy:
  1. Fetch country-based supervision page (server-rendered HTML tables)
  2. Extract case listings per country (ficha_id, case_name, date)
  3. Fetch individual case detail pages (ver_ficha_tecnica.cfm)
  4. Extract case metadata + summary
  5. Optionally download sentence PDFs for full text extraction
"""

import re
from collections.abc import AsyncIterator
from datetime import date

from bs4 import BeautifulSoup, Tag

from src.config.settings import ScraperSettings
from src.models.jurisprudence import ParsedCidhCase, RawCidhCase
from src.utils.http import HttpClient
from src.utils.logging import get_logger

log = get_logger(__name__)

BASE_URL = "https://www.corteidh.or.cr"
SUPERVISION_URL = f"{BASE_URL}/casos_en_supervision_por_pais.cfm?lang=es"

# Pattern to extract ficha ID from href: ver_ficha_tecnica.cfm?nId_Ficha=309
_FICHA_ID_RE = re.compile(r"nId_Ficha=(\d+)", re.IGNORECASE)

# Date patterns found in CIDH pages (e.g., "15 de septiembre de 2005")
_MONTH_MAP = {
    "enero": 1, "febrero": 2, "marzo": 3, "abril": 4,
    "mayo": 5, "junio": 6, "julio": 7, "agosto": 8,
    "septiembre": 9, "octubre": 10, "noviembre": 11, "diciembre": 12,
}
_DATE_RE = re.compile(
    r"(\d{1,2})\s+de\s+(\w+)\s+de\s+(\d{4})", re.IGNORECASE
)


def _parse_spanish_date(text: str) -> date | None:
    """Parse a Spanish date string like '15 de septiembre de 2005'."""
    match = _DATE_RE.search(text)
    if not match:
        return None
    day, month_str, year = match.groups()
    month = _MONTH_MAP.get(month_str.lower())
    if not month:
        return None
    try:
        return date(int(year), month, int(day))
    except ValueError:
        return None


class CidhScraper:
    """Scraper for CIDH cases from corteidh.or.cr."""

    def __init__(self, settings: ScraperSettings):
        self.http = HttpClient(settings)

    async def scrape_case_index(
        self, countries: list[str] | None = None,
    ) -> list[RawCidhCase]:
        """
        Fetch the supervision-by-country page and extract case listings.

        The page uses collapsible accordion sections per country. Structure:
          - Country header: <a class="ver_detalle_estado_lnk" id_estado="N">Country</a>
          - Case rows: <tr class="tr_pais_0_N" style="display: none"> with ficha links
          - Total row: <td>Total de casos de Country: X</td>

        Args:
            countries: List of country names to filter (e.g., ["México"]).
                      If None, returns all countries.
        """
        log.info("cidh.fetching_index", url=SUPERVISION_URL)
        response = await self.http.get(SUPERVISION_URL)
        soup = BeautifulSoup(response.text, "html.parser")

        # Step 1: Build a map of id_estado -> country name from toggle links
        country_map: dict[str, str] = {}
        for a_tag in soup.find_all("a", class_="ver_detalle_estado_lnk"):
            id_estado = a_tag.get("id_estado", "")
            name = a_tag.get_text(strip=True)
            if id_estado and name:
                country_map[id_estado] = name

        log.info(
            "cidh.countries_found",
            count=len(country_map),
            names=list(country_map.values()),
        )

        # Step 2: For each country, find case rows by their CSS class
        # Case rows have class="tr_pais_{n_tabla}_{id_estado}"
        cases: list[RawCidhCase] = []

        for id_estado, country_name in country_map.items():
            # Case rows use class "tr_pais_0_{id_estado}" (n_tabla is usually 0)
            row_class = f"tr_pais_0_{id_estado}"
            case_rows = soup.find_all("tr", class_=row_class)

            for tr in case_rows:
                self._parse_case_row(tr, country_name, cases)

        # Filter by country if specified
        if countries:
            country_lower = {c.lower() for c in countries}
            cases = [
                c for c in cases
                if c.country.lower() in country_lower
                or any(cl in c.country.lower() for cl in country_lower)
            ]

        log.info(
            "cidh.index_parsed",
            total_cases=len(cases),
            countries=countries,
        )
        return cases

    def _parse_case_row(
        self, tr: Tag, country: str, cases: list[RawCidhCase]
    ) -> None:
        """Extract case data from a table row using semantic detection.

        Uses content-based detection instead of positional column indices
        to be resilient to CIDH page layout changes:
          - Case name cell: found by searching for ver_ficha_tecnica links,
            or the cell with the longest text that isn't a date/number
          - Date cell: found by searching for Spanish date patterns
          - Escritos link: found by class="ver_escritos"

        Skip "Total" rows which have colspan and no case data.
        """
        # Get only direct <td> children (avoid nested table cells)
        cells = tr.find_all("td", recursive=False)
        if len(cells) < 2:
            return

        # Skip "Total de casos" summary rows
        all_text = tr.get_text(strip=True).lower()
        if "total de casos" in all_text:
            return

        # --- Semantic detection: find case name cell ---
        # Strategy: search all cells for a ver_ficha_tecnica link first,
        # then fall back to the cell with the longest non-numeric text.
        case_name = ""
        ficha_id = ""
        source_url = ""
        name_cell = None

        # Pass 1: Look for ficha_tecnica link in any cell
        for cell in cells:
            for a in cell.find_all("a", href=True):
                if "ver_ficha_tecnica" in a["href"]:
                    name_cell = cell
                    href = a["href"]
                    match = _FICHA_ID_RE.search(href)
                    if not match:
                        continue
                    ficha_id = match.group(1)
                    case_name = a.get_text(strip=True)
                    source_url = (
                        href if href.startswith("http")
                        else f"{BASE_URL}/{href.lstrip('/')}"
                    )
                    break
            if name_cell:
                break

        # Pass 2: No ficha link — find the cell with the longest text
        # (excluding pure numbers, dates, and very short cells)
        if not name_cell:
            best_cell = None
            best_len = 0
            for cell in cells:
                text = cell.get_text(strip=True)
                # Skip cells that are just numbers or dates
                if not text or text.isdigit() or _DATE_RE.search(text):
                    continue
                if len(text) > best_len:
                    best_len = len(text)
                    best_cell = cell
            if best_cell and best_len > 3:
                name_cell = best_cell
                case_name = best_cell.get_text(strip=True)

        if not case_name:
            return

        # Extract ficha_id from escritos link or tr id (for cases without ficha page)
        if not ficha_id:
            escritos_link = tr.find("a", class_="ver_escritos")
            if escritos_link and escritos_link.get("id_row"):
                ficha_id = f"exp_{escritos_link['id_row']}"
            else:
                tr_id = tr.get("id", "")
                id_match = re.search(r"tr_pais_\d+_(\d+)$", tr_id)
                if id_match:
                    ficha_id = f"exp_{id_match.group(1)}"
                else:
                    return

        # --- Semantic detection: find date cell ---
        # Search all cells for a Spanish date pattern
        date_text = ""
        for cell in cells:
            if cell is name_cell:
                continue
            cell_text = cell.get_text(strip=True)
            date_match = _DATE_RE.search(cell_text)
            if date_match:
                date_text = date_match.group(0)
                # Also extract source URL from PDF links in this cell
                if not source_url:
                    pdf_link = cell.find("a", href=True)
                    if pdf_link:
                        href = pdf_link["href"]
                        source_url = (
                            href if href.startswith("http")
                            else f"{BASE_URL}/{href.lstrip('/')}"
                        )
                break

        if not source_url:
            source_url = SUPERVISION_URL

        cases.append(RawCidhCase(
            ficha_id=ficha_id,
            case_name=case_name,
            country=country if country else self._extract_country_from_name(case_name),
            sentence_date=date_text,
            source_url=source_url,
        ))

    @staticmethod
    def _extract_country_from_name(case_name: str) -> str:
        """Extract country from case name like 'Radilla Pacheco vs. México'."""
        parts = re.split(r"\s+[Vv][Ss]\.?\s+", case_name)
        return parts[-1].strip() if len(parts) > 1 else ""

    async def scrape_case_detail(self, raw: RawCidhCase) -> ParsedCidhCase:
        """
        Fetch a case's ficha tecnica page and extract detailed metadata.

        Cases with ficha IDs starting with "exp_" lack a ficha tecnica page
        (newer cases on the supervision page). For those, we return a minimal
        ParsedCidhCase using the index data and source_url (sentence PDF).
        """
        log.info(
            "cidh.fetching_detail",
            ficha_id=raw.ficha_id,
            case_name=raw.case_name,
        )

        decision_date = _parse_spanish_date(raw.sentence_date)

        # Cases without a ficha tecnica page (newer entries)
        if raw.ficha_id.startswith("exp_"):
            log.info(
                "cidh.no_ficha_page",
                ficha_id=raw.ficha_id,
                case_name=raw.case_name,
            )
            return ParsedCidhCase(
                case_name=raw.case_name,
                case_number=raw.ficha_id,
                country=raw.country,
                decision_date=decision_date,
                case_type="sentencia",
                summary="",
                full_text="",
                source_url=raw.source_url,
            )

        url = f"{BASE_URL}/ver_ficha_tecnica.cfm?nId_Ficha={raw.ficha_id}&lang=es"
        response = await self.http.get(url)
        soup = BeautifulSoup(response.text, "html.parser")

        # Extract summary from the page content
        summary = self._extract_summary(soup)

        # Extract country if not already set
        country = raw.country
        if not country:
            country = self._extract_field(soup, "Estado Demandado")

        # Parse the sentence date
        if not decision_date:
            # Try to find date in the detail page
            date_text = self._extract_field(soup, "Fecha de Sentencia")
            if date_text:
                decision_date = _parse_spanish_date(date_text)

        # Find PDF link
        pdf_url = ""
        for a in soup.find_all("a", href=True):
            href = a["href"]
            if href.endswith(".pdf") and ("ficha" in href.lower() or "sentencia" in href.lower()):
                pdf_url = href if href.startswith("http") else f"{BASE_URL}/{href.lstrip('/')}"
                break

        # Determine case type
        case_type = self._determine_case_type(soup)

        # Build full text from the page content
        full_text = self._extract_full_text(soup)

        return ParsedCidhCase(
            case_name=raw.case_name,
            case_number=raw.ficha_id,
            country=country,
            decision_date=decision_date,
            case_type=case_type,
            summary=summary,
            full_text=full_text,
            source_url=url,
        )

    @staticmethod
    def _extract_field(soup: BeautifulSoup, label: str) -> str:
        """Extract a field value by its label text."""
        for element in soup.find_all(string=re.compile(label, re.IGNORECASE)):
            parent = element.parent
            if parent:
                # The value is usually in the next sibling or same container
                next_text = parent.find_next(string=True)
                if next_text:
                    value = next_text.strip().strip(":")
                    if value and value != label:
                        return value
        return ""

    @staticmethod
    def _extract_summary(soup: BeautifulSoup) -> str:
        """Extract the case summary/hechos from the page."""
        # Look for sections with "Hechos" or "Resumen" headers
        for keyword in ["Hechos", "Resumen", "Sumilla"]:
            header = soup.find(string=re.compile(keyword, re.IGNORECASE))
            if header:
                parent = header.find_parent()
                if parent:
                    # Get the text after this header
                    next_sibling = parent.find_next_sibling()
                    if next_sibling:
                        text = next_sibling.get_text(strip=True)
                        if len(text) > 50:
                            return text[:3000]

        # Fallback: get the main content area
        main = soup.find("div", class_=re.compile("content|main|body", re.IGNORECASE))
        if main:
            return main.get_text(strip=True)[:2000]

        return ""

    @staticmethod
    def _extract_full_text(soup: BeautifulSoup) -> str:
        """Extract all text content from the case page."""
        # Remove script and style elements
        for tag in soup(["script", "style", "nav", "header", "footer"]):
            tag.decompose()

        text = soup.get_text(separator="\n", strip=True)
        # Clean up excessive whitespace
        lines = [line.strip() for line in text.splitlines() if line.strip()]
        return "\n".join(lines)[:10000]  # Cap at 10K chars

    @staticmethod
    def _determine_case_type(soup: BeautifulSoup) -> str:
        """Determine if this is a sentencia, opinion consultiva, etc."""
        text = soup.get_text().lower()
        if "opinión consultiva" in text or "opinion consultiva" in text:
            return "opinion_consultiva"
        if "medidas provisionales" in text:
            return "medidas_provisionales"
        return "sentencia"

    async def scrape_cases(
        self, countries: list[str] | None = None,
    ) -> AsyncIterator[ParsedCidhCase]:
        """
        Full scraping flow: index → detail for each case.

        Args:
            countries: Filter by country. None = all countries.
        """
        raw_cases = await self.scrape_case_index(countries)

        for raw in raw_cases:
            try:
                parsed = await self.scrape_case_detail(raw)
                yield parsed
            except Exception:
                log.exception(
                    "cidh.detail_failed",
                    ficha_id=raw.ficha_id,
                    case_name=raw.case_name,
                )

    async def close(self) -> None:
        await self.http.close()
