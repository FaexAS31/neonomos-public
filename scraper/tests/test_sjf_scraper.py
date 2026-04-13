"""Tests for SJF scraper parsing logic (no network calls)."""

import pytest

from src.scrapers.sjf_scraper import SjfScraper, _strip_html, _map_instancia
from src.config.settings import ScraperSettings


class TestStripHtml:
    def test_strips_tags(self):
        assert _strip_html("<p>Hello <b>world</b></p>") == "Hello world"

    def test_unescapes_entities(self):
        assert _strip_html("Constituci&oacute;n &amp; Ley") == "Constitución & Ley"

    def test_handles_none(self):
        assert _strip_html(None) == ""

    def test_handles_empty(self):
        assert _strip_html("") == ""

    def test_complex_html(self):
        html = '<p>Hechos: <a href="#ref">Art. 123</a> de la <i>Ley</i>.</p>'
        assert _strip_html(html) == "Hechos: Art. 123 de la Ley."


class TestMapInstancia:
    def test_returns_sala_when_string(self):
        assert _map_instancia("Pleno", "S.C.J.N.") == "Pleno"

    def test_falls_back_to_abr(self):
        assert _map_instancia(None, "S.C.J.N.") == "S.C.J.N."

    def test_returns_empty_when_none(self):
        assert _map_instancia(None, None) == ""


class TestParseTesis:
    """Test _parse_tesis with mock data matching SJF API responses."""

    @pytest.fixture
    def scraper(self):
        settings = ScraperSettings(
            database_url="postgresql://test",
            request_delay_seconds=0,
        )
        return SjfScraper(settings)

    def test_parses_jurisprudencia(self, scraper):
        search_doc = {
            "ius": 2031822,
            "rubro": "BENEFICIO PRELIBERACIONAL",
            "claveTesis": "P./J. 6/2026 (12a.)",
            "ta_tj": 1,
            "semanal": 1,
            "epocaAbr": "12a. Época",
            "instanciaAbr": "S.C.J.N.",
        }
        detail = {
            "ius": 2031822,
            "rubro": "BENEFICIO PRELIBERACIONAL",
            "claveTesis": "P./J. 6/2026 (12a.)",
            "texto": "<p>Hechos: Una persona condenada...</p>",
            "precedentes": "<p>Amparo en revisión 158/2025.</p>",
            "epoca": "Duodécima Época",
            "sala": "Pleno",
            "materias": "Penal",
            "tipoTesis": "Tesis Jurisprudenciales",
        }

        result = scraper._parse_tesis(search_doc, detail)

        assert result is not None
        assert result.registro_digital == "2031822"
        assert result.tipo == "jurisprudencia"
        assert result.epoca == "Duodécima Época"
        assert result.rubro == "BENEFICIO PRELIBERACIONAL"
        assert result.texto == "Hechos: Una persona condenada..."
        assert result.precedentes == "Amparo en revisión 158/2025."
        assert result.materia == ["Penal"]
        assert result.tesis_num == "P./J. 6/2026 (12a.)"
        assert result.source_url == "https://sjf2.scjn.gob.mx/detalle/tesis/2031822"
        assert result.content_hash  # auto-generated

    def test_parses_tesis_aislada(self, scraper):
        search_doc = {
            "ius": 2031900,
            "rubro": "TESIS AISLADA",
            "claveTesis": "I.1o.C.1 CS (12a.)",
            "ta_tj": 2,
            "semanal": 1,
            "epocaAbr": "12a. Época",
            "instanciaAbr": "T.C.C.",
        }
        detail = {
            "ius": 2031900,
            "rubro": "TESIS AISLADA",
            "claveTesis": "I.1o.C.1 CS (12a.)",
            "texto": "<p>Texto de la tesis aislada.</p>",
            "precedentes": "",
            "materias": "Civil",
        }

        result = scraper._parse_tesis(search_doc, detail)

        assert result is not None
        assert result.tipo == "tesis_aislada"
        assert result.materia == ["Civil"]

    def test_returns_none_for_empty_texto(self, scraper):
        search_doc = {"ius": 1234, "ta_tj": 1}
        detail = {"texto": "", "rubro": "Test"}

        result = scraper._parse_tesis(search_doc, detail)
        assert result is None

    def test_returns_none_for_no_ius(self, scraper):
        search_doc = {"ta_tj": 1}
        detail = {"texto": "some text"}

        result = scraper._parse_tesis(search_doc, detail)
        assert result is None

    def test_handles_multiple_materias(self, scraper):
        search_doc = {"ius": 5555, "ta_tj": 1, "epocaAbr": "11a."}
        detail = {
            "texto": "<p>Texto.</p>",
            "rubro": "Test",
            "materias": "Penal, Civil",
        }

        result = scraper._parse_tesis(search_doc, detail)
        assert result is not None
        assert result.materia == ["Penal", "Civil"]

    def test_instancia_from_detail_sala_string(self, scraper):
        search_doc = {"ius": 6666, "ta_tj": 1, "instanciaAbr": "T.C.C."}
        detail = {
            "texto": "<p>Texto.</p>",
            "rubro": "Test",
            "sala": "Primera Sala",
        }

        result = scraper._parse_tesis(search_doc, detail)
        assert result is not None
        assert result.instancia == "Primera Sala"

    def test_instancia_fallback_to_abr(self, scraper):
        search_doc = {"ius": 7777, "ta_tj": 1, "instanciaAbr": "T.C.C."}
        detail = {
            "texto": "<p>Texto.</p>",
            "rubro": "Test",
            "sala": 6,  # int, not string
        }

        result = scraper._parse_tesis(search_doc, detail)
        assert result is not None
        assert result.instancia == "T.C.C."
