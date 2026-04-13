"""Tests for the CIDH scraper HTML parsing logic."""

import pytest
from bs4 import BeautifulSoup

from src.scrapers.cidh_scraper import CidhScraper, _parse_spanish_date


# Representative HTML snippet from corteidh.or.cr supervision page.
# Includes a country header, two case rows (one with ficha link, one without),
# and a "Total" summary row.
SAMPLE_HTML = """
<html><body><table>
  <tr>
    <td colspan="6" align="left" bgcolor="#cce9fe">
      <a href="javascript: void(0)" class="ver_detalle_estado_lnk" id_estado="22" n_tabla="0">México</a>
      <a href="javascript: void(0)" class="ver_detalle_estado_lnk_ico" id="lupa_0_22" id_estado="22" n_tabla="0">+</a>
      <a href="javascript: void(0)" class="ocultar_detalle_estado_lnk_ico" id="cancel_0_22" id_estado="22" n_tabla="0">-</a>
    </td>
  </tr>

  <!-- Case WITH ficha tecnica link -->
  <tr id="tr_pais_0_92" class="tr_pais_0_22" style="display: none">
    <td align="center" bgcolor="#edf7fe" valign="top">199</td>
    <td bgcolor="#edf7fe" valign="top">
      <a href="ver_ficha_tecnica.cfm?nId_Ficha=347&amp;lang=es" target="_blank">González y otras ("Campo Algodonero")</a>
    </td>
    <td bgcolor="#edf7fe" valign="top">
      <a href="https://www.corteidh.or.cr/docs/casos/articulos/seriec_205_esp.pdf" target="_blank">16 de noviembre de 2009</a>
    </td>
    <td bgcolor="#edf7fe" valign="top" style="font-size: 10px">
      <a href="https://www.corteidh.or.cr/docs/supervisiones/gonzalez_21_05_13.pdf" target="_blank">21 de mayo de 2013</a><br />
    </td>
    <td align="left" bgcolor="#edf7fe" valign="top">
      <table width="100%" border="0" cellspacing="1" cellpadding="1">
        <tr><td>Declaradas cumplidas</td><td><a href="doc.pdf"><img src="pdf.gif" /></a></td></tr>
        <tr><td>Pendientes</td><td><a href="doc2.pdf"><img src="pdf.gif" /></a></td></tr>
      </table>
    </td>
    <td align="center" bgcolor="#edf7fe" valign="top">
      <a href="ver_supervision_escritos.cfm?nId_expediente=92&amp;lang=es" class="ver_escritos" id_row="92">Escritos GNR</a>
    </td>
  </tr>

  <!-- Case WITHOUT ficha tecnica link (newer case) -->
  <tr id="tr_pais_0_252" class="tr_pais_0_22" style="display: none">
    <td align="center" bgcolor="#edf7fe" valign="top">205</td>
    <td bgcolor="#edf7fe" valign="top">
      Trueba Arciniega y otros
    </td>
    <td bgcolor="#edf7fe" valign="top">
      <a href="https://www.corteidh.or.cr/docs/casos/articulos/seriec_369_esp.pdf" target="_blank">27 de noviembre de 2018</a>
    </td>
    <td bgcolor="#edf7fe" style="font-size: 10px" valign="top">
      <a href="https://www.corteidh.or.cr/docs/supervisiones/trueba_arciniega_19_04_23.pdf" target="_blank">19 de abril de 2023</a><br />
    </td>
    <td align="left" bgcolor="#edf7fe" valign="top">
      <table width="100%" border="0" cellspacing="1" cellpadding="1">
        <tr><td>Declaradas cumplidas</td><td><a href="doc.pdf"><img src="pdf.gif" /></a></td></tr>
      </table>
    </td>
    <td align="center" bgcolor="#edf7fe" valign="top">
      <a href="ver_supervision_escritos.cfm?nId_expediente=252&amp;lang=es" class="ver_escritos" id_row="252">Escritos GNR</a>
    </td>
  </tr>

  <!-- Total row -->
  <tr id="tr_pais_0_total" class="tr_pais_0_22" style="display: none">
    <td align="center" bgcolor="#edf7fe">&nbsp;</td>
    <td colspan="5" align="left" bgcolor="#edf7fe">Total de casos de México: 2</td>
  </tr>

  <!-- Second country -->
  <tr>
    <td colspan="6" align="left" bgcolor="#cce9fe">
      <a href="javascript: void(0)" class="ver_detalle_estado_lnk" id_estado="26" n_tabla="0">Perú</a>
      <a href="javascript: void(0)" class="ver_detalle_estado_lnk_ico" id="lupa_0_26" id_estado="26" n_tabla="0">+</a>
    </td>
  </tr>

  <tr id="tr_pais_0_5" class="tr_pais_0_26" style="display: none">
    <td align="center" bgcolor="#edf7fe" valign="top">5</td>
    <td bgcolor="#edf7fe" valign="top">
      <a href="ver_ficha_tecnica.cfm?nId_Ficha=312&amp;lang=es" target="_blank">Neira Alegría y otros</a>
    </td>
    <td bgcolor="#edf7fe" valign="top">19 de enero de 1995</td>
    <td bgcolor="#edf7fe" valign="top" style="font-size: 10px"></td>
    <td align="left" bgcolor="#edf7fe" valign="top"></td>
    <td align="center" bgcolor="#edf7fe" valign="top">
      <a href="ver_supervision_escritos.cfm?nId_expediente=5&amp;lang=es" class="ver_escritos" id_row="5">Escritos GNR</a>
    </td>
  </tr>

  <tr id="tr_pais_0_total_26" class="tr_pais_0_26" style="display: none">
    <td align="center" bgcolor="#edf7fe">&nbsp;</td>
    <td colspan="5" align="left" bgcolor="#edf7fe">Total de casos de Perú: 1</td>
  </tr>
</table></body></html>
"""


class TestParseSpanishDate:
    def test_valid_date(self):
        d = _parse_spanish_date("16 de noviembre de 2009")
        assert d is not None
        assert d.year == 2009
        assert d.month == 11
        assert d.day == 16

    def test_another_date(self):
        d = _parse_spanish_date("27 de agosto de 1998")
        assert d is not None
        assert d.year == 1998
        assert d.month == 8
        assert d.day == 27

    def test_invalid_month(self):
        assert _parse_spanish_date("15 de foobar de 2020") is None

    def test_no_match(self):
        assert _parse_spanish_date("no date here") is None

    def test_empty(self):
        assert _parse_spanish_date("") is None


class TestParseIndex:
    """Test the index parsing logic using the sample HTML."""

    def _parse(self, html: str = SAMPLE_HTML):
        """Parse HTML and return (country_map, cases) using the same logic as the scraper."""
        import re
        soup = BeautifulSoup(html, "html.parser")

        # Build country map (same as scrape_case_index)
        country_map = {}
        for a_tag in soup.find_all("a", class_="ver_detalle_estado_lnk"):
            id_estado = a_tag.get("id_estado", "")
            name = a_tag.get_text(strip=True)
            if id_estado and name:
                country_map[id_estado] = name

        # Parse case rows
        # We need a CidhScraper instance for _parse_case_row
        from unittest.mock import MagicMock
        scraper = CidhScraper.__new__(CidhScraper)

        cases = []
        for id_estado, country_name in country_map.items():
            row_class = f"tr_pais_0_{id_estado}"
            case_rows = soup.find_all("tr", class_=row_class)
            for tr in case_rows:
                scraper._parse_case_row(tr, country_name, cases)

        return country_map, cases

    def test_finds_countries(self):
        country_map, _ = self._parse()
        assert len(country_map) == 2
        assert country_map["22"] == "México"
        assert country_map["26"] == "Perú"

    def test_finds_all_cases(self):
        _, cases = self._parse()
        assert len(cases) == 3  # 2 México + 1 Perú

    def test_mexico_ficha_case(self):
        _, cases = self._parse()
        mexico_cases = [c for c in cases if c.country == "México"]
        assert len(mexico_cases) == 2

        # First case (with ficha link)
        campo = mexico_cases[0]
        assert campo.ficha_id == "347"
        assert "Campo Algodonero" in campo.case_name
        assert campo.country == "México"
        assert campo.sentence_date == "16 de noviembre de 2009"
        assert "ver_ficha_tecnica" in campo.source_url

    def test_mexico_no_ficha_case(self):
        _, cases = self._parse()
        mexico_cases = [c for c in cases if c.country == "México"]

        # Second case (without ficha link)
        trueba = mexico_cases[1]
        assert trueba.ficha_id == "exp_252"
        assert trueba.case_name == "Trueba Arciniega y otros"
        assert trueba.country == "México"
        assert trueba.sentence_date == "27 de noviembre de 2018"
        assert "seriec_369_esp.pdf" in trueba.source_url

    def test_peru_case(self):
        _, cases = self._parse()
        peru_cases = [c for c in cases if c.country == "Perú"]
        assert len(peru_cases) == 1
        assert peru_cases[0].ficha_id == "312"
        assert peru_cases[0].case_name == "Neira Alegría y otros"
        assert peru_cases[0].sentence_date == "19 de enero de 1995"

    def test_skips_total_rows(self):
        _, cases = self._parse()
        # "Total de casos" rows must not appear as cases
        for c in cases:
            assert "Total de casos" not in c.case_name

    def test_country_filter(self):
        _, cases = self._parse()
        # Simulate country filter
        country_lower = {"méxico"}
        filtered = [
            c for c in cases
            if c.country.lower() in country_lower
            or any(cl in c.country.lower() for cl in country_lower)
        ]
        assert len(filtered) == 2
        assert all(c.country == "México" for c in filtered)

    def test_empty_html_returns_no_cases(self):
        _, cases = self._parse("<html><body></body></html>")
        assert len(cases) == 0
