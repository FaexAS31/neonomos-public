"""
Scraper for the Semanario Judicial de la Federación (SJF).

Source: sjf2.scjn.gob.mx
API: JHipster microservice gateway — public endpoints, no auth required.

Endpoints:
  - POST /services/sjftesismicroservice/api/public/tesis?page={n}&size={s}
    Search/list tesis with classifiers, searchTerms, pagination.
  - GET  /services/sjftesismicroservice/api/public/tesis/{ius}?isSemanal={0|1}
    Detail with full texto, precedentes, materias.

Strategy:
  1. Paginate through search endpoint filtered by materia
  2. For each tesis, fetch detail to get full texto + precedentes
  3. Strip HTML tags from texto/precedentes
  4. Yield ParsedTesis ready for embedding + upsert
"""

import re
from collections.abc import AsyncIterator
from html import unescape

from src.config.settings import ScraperSettings
from src.models.jurisprudence import ParsedTesis, RawTesis
from src.utils.http import HttpClient
from src.utils.logging import get_logger

log = get_logger(__name__)

BASE_URL = "https://sjf2.scjn.gob.mx"
SEARCH_URL = f"{BASE_URL}/services/sjftesismicroservice/api/public/tesis"

# Materias of interest for BC lawyers
DEFAULT_MATERIAS = ["Penal", "Civil", "Constitucional", "Laboral", "Administrativa"]

# Época mapping (short key → API value)
EPOCA_MAP = {
    "5ta": "Quinta Época",
    "6ta": "Sexta Época",
    "7ma": "Séptima Época",
    "8va": "Octava Época",
    "9na": "Novena Época",
    "10ma": "Décima Época",
    "11va": "Undécima Época",
    "12va": "Duodécima Época",
}
DEFAULT_EPOCAS = ["5ta", "6ta", "7ma", "8va", "9na", "10ma", "11va", "12va"]

# Incremental mode: stop after this many consecutive known tesis
CONSECUTIVE_KNOWN_THRESHOLD = 50

# Map API ta_tj values to our tipo
_TIPO_MAP = {
    1: "jurisprudencia",
    2: "tesis_aislada",
}

# Strip HTML tags
_HTML_TAG_RE = re.compile(r"<[^>]+>")


def _strip_html(text: str | None) -> str:
    """Remove HTML tags and unescape entities."""
    if not text:
        return ""
    clean = _HTML_TAG_RE.sub("", text)
    return unescape(clean).strip()


def _map_instancia(sala: str | None, instancia_abr: str | None) -> str:
    """Map SJF sala/instancia fields to a readable string."""
    if sala:
        return sala
    if instancia_abr:
        return instancia_abr
    return ""


class SjfScraper:
    """Scraper for SCJN tesis from the Semanario Judicial de la Federación."""

    def __init__(self, settings: ScraperSettings):
        self.http = HttpClient(settings)
        self.settings = settings

    async def scrape_tesis(
        self,
        materias: list[str] | None = None,
        epocas: list[str] | None = None,
        max_tesis: int = 0,
        page_size: int = 20,
    ) -> AsyncIterator[ParsedTesis]:
        """
        Scrape tesis from SJF, paginating through search results.

        Args:
            materias: Materias to filter by. Defaults to DEFAULT_MATERIAS.
            epocas: Época keys to filter by. Defaults to DEFAULT_EPOCAS.
            max_tesis: Maximum tesis to scrape total (0 = unlimited).
            page_size: Results per page (max 20 from API).
        """
        if materias is None:
            materias = DEFAULT_MATERIAS
        if epocas is None:
            epocas = DEFAULT_EPOCAS

        total_scraped = 0
        seen_ids: set[str] = set()

        for epoca in epocas:
            if max_tesis > 0 and total_scraped >= max_tesis:
                break

            for materia in materias:
                if max_tesis > 0 and total_scraped >= max_tesis:
                    break

                log.info("sjf_scraping_combo", epoca=epoca, materia=materia)
                page = 0

                while max_tesis == 0 or total_scraped < max_tesis:
                    results = await self._search_page(
                        materia, page, page_size, epoca=epoca
                    )
                    if not results:
                        break

                    documents = results.get("documents", [])
                    if not documents:
                        break

                    total_api = results.get("total", 0)
                    log.info(
                        "sjf_search_page",
                        epoca=epoca,
                        materia=materia,
                        page=page,
                        docs=len(documents),
                        total=total_api,
                    )

                    for doc in documents:
                        if max_tesis > 0 and total_scraped >= max_tesis:
                            break

                        ius = doc.get("ius")
                        if not ius:
                            continue

                        ius_str = str(ius)
                        if ius_str in seen_ids:
                            continue
                        seen_ids.add(ius_str)

                        is_semanal = doc.get("semanal", 0)

                        detail = await self._fetch_detail(ius, is_semanal)
                        if not detail:
                            continue

                        parsed = self._parse_tesis(doc, detail)
                        if parsed:
                            total_scraped += 1
                            yield parsed

                    page += 1
                    if page * page_size >= total_api:
                        break

                log.info(
                    "sjf_combo_complete",
                    epoca=epoca,
                    materia=materia,
                    scraped=total_scraped,
                )

        log.info("sjf_scrape_complete", total=total_scraped, deduped=len(seen_ids))

    async def scrape_tesis_incremental(
        self,
        known_ids: set[str],
        materias: list[str] | None = None,
        epocas: list[str] | None = None,
        page_size: int = 20,
    ) -> AsyncIterator[ParsedTesis]:
        """
        Incremental scrape: yield only tesis not in known_ids.

        Stops scraping a materia×época combo when CONSECUTIVE_KNOWN_THRESHOLD
        consecutive known tesis are encountered (meaning we've reached
        already-scraped territory).

        Args:
            known_ids: Set of registro_digital values already in DB.
            materias: Materias to filter by. Defaults to DEFAULT_MATERIAS.
            epocas: Época keys to filter by. Defaults to DEFAULT_EPOCAS.
            page_size: Results per page (max 20 from API).
        """
        if materias is None:
            materias = DEFAULT_MATERIAS
        if epocas is None:
            epocas = DEFAULT_EPOCAS

        total_new = 0
        total_known = 0

        for epoca in epocas:
            for materia in materias:
                log.info("sjf_incremental_combo", epoca=epoca, materia=materia)
                page = 0
                consecutive_known = 0
                combo_new = 0

                while True:
                    results = await self._search_page(
                        materia, page, page_size, epoca=epoca
                    )
                    if not results:
                        break

                    documents = results.get("documents", [])
                    if not documents:
                        break

                    total_api = results.get("total", 0)
                    log.info(
                        "sjf_incremental_page",
                        epoca=epoca,
                        materia=materia,
                        page=page,
                        docs=len(documents),
                        total=total_api,
                    )

                    for doc in documents:
                        ius = doc.get("ius")
                        if not ius:
                            continue

                        if str(ius) in known_ids:
                            consecutive_known += 1
                            total_known += 1
                            if consecutive_known >= CONSECUTIVE_KNOWN_THRESHOLD:
                                log.info(
                                    "sjf_incremental_threshold_reached",
                                    epoca=epoca,
                                    materia=materia,
                                    consecutive=consecutive_known,
                                )
                                break
                            continue

                        # New tesis found — reset consecutive counter
                        consecutive_known = 0
                        is_semanal = doc.get("semanal", 0)

                        detail = await self._fetch_detail(ius, is_semanal)
                        if not detail:
                            continue

                        parsed = self._parse_tesis(doc, detail)
                        if parsed:
                            total_new += 1
                            combo_new += 1
                            yield parsed

                    if consecutive_known >= CONSECUTIVE_KNOWN_THRESHOLD:
                        break

                    page += 1
                    if page * page_size >= total_api:
                        break

                log.info(
                    "sjf_incremental_combo_complete",
                    epoca=epoca,
                    materia=materia,
                    new=combo_new,
                )

        log.info(
            "sjf_incremental_complete",
            total_new=total_new,
            total_known_skipped=total_known,
        )

    async def _search_page(
        self,
        materia: str,
        page: int,
        size: int,
        epoca: str | None = None,
    ) -> dict | None:
        """POST to search endpoint for a single page."""
        url = f"{SEARCH_URL}?page={page}&size={size}"
        classifiers = [{"name": "materias", "value": [materia]}]
        if epoca and epoca in EPOCA_MAP:
            classifiers.append({"name": "epoca", "value": [EPOCA_MAP[epoca]]})
        body = {
            "classifiers": classifiers,
            "searchTerms": [],
            "bFacet": False,
            "ius": [],
        }

        try:
            response = await self.http.post(
                url,
                json=body,
                headers={"Content-Type": "application/json"},
            )
            return response.json()
        except Exception as e:
            log.error("sjf_search_error", materia=materia, page=page, error=str(e))
            return None

    async def _fetch_detail(self, ius: int, is_semanal: int) -> dict | None:
        """GET detail for a specific tesis by IUS number."""
        url = f"{SEARCH_URL}/{ius}?isSemanal={is_semanal}&hostName=sjf2.scjn.gob.mx"

        try:
            response = await self.http.get(url)
            return response.json()
        except Exception as e:
            log.warning("sjf_detail_error", ius=ius, error=str(e))
            return None

    def _parse_tesis(self, search_doc: dict, detail: dict) -> ParsedTesis | None:
        """Convert API response to ParsedTesis."""
        ius = str(search_doc.get("ius", ""))
        if not ius:
            return None

        texto_raw = detail.get("texto", "")
        texto = _strip_html(texto_raw)
        if not texto:
            log.warning("sjf_empty_texto", ius=ius)
            return None

        ta_tj = search_doc.get("ta_tj", 0)
        tipo = _TIPO_MAP.get(ta_tj, "tesis_aislada")

        materias_str = detail.get("materias") or search_doc.get("materias") or ""
        materia_list = [
            m.strip()
            for m in (materias_str if isinstance(materias_str, str) else str(materias_str)).split(",")
            if m.strip()
        ]

        rubro = _strip_html(detail.get("rubro", search_doc.get("rubro", "")))
        precedentes = _strip_html(detail.get("precedentes", ""))

        raw = RawTesis(
            registro_digital=ius,
            tipo=tipo,
            epoca=detail.get("epoca") or search_doc.get("epocaAbr", ""),
            instancia=_map_instancia(
                detail.get("sala") if isinstance(detail.get("sala"), str) else None,
                search_doc.get("instanciaAbr"),
            ),
            materia=materia_list,
            tesis_num=detail.get("claveTesis") or search_doc.get("claveTesis", ""),
            rubro=rubro,
            texto=texto,
            precedentes=precedentes,
            source_url=f"https://sjf2.scjn.gob.mx/detalle/tesis/{ius}",
        )

        return ParsedTesis(
            registro_digital=raw.registro_digital,
            tipo=raw.tipo,
            epoca=raw.epoca,
            instancia=raw.instancia,
            materia=raw.materia,
            tesis_num=raw.tesis_num,
            rubro=raw.rubro,
            texto=raw.texto,
            precedentes=raw.precedentes,
            source_url=raw.source_url,
        )

    async def close(self) -> None:
        await self.http.close()
