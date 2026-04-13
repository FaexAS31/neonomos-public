from src.models.article import ParsedArticle
from src.parsers.cross_references import extract_cross_references


def _make_article(num: str, content: str) -> ParsedArticle:
    return ParsedArticle(
        code_id="penal_bc",
        book="Libro Primero",
        title="Título I",
        chapter="Capítulo I",
        article_num=num,
        content=content,
    )


def test_single_reference():
    article = _make_article(
        "10",
        "según lo dispuesto en el artículo 5 de este código",
    )
    refs = extract_cross_references(article, {"5", "10", "15"})
    assert len(refs) == 1
    assert refs[0].target_article_num == "5"


def test_abbreviated_reference():
    article = _make_article(
        "10",
        "conforme al art. 15 se aplicará la sanción",
    )
    refs = extract_cross_references(article, {"5", "10", "15"})
    assert len(refs) == 1
    assert refs[0].target_article_num == "15"


def test_no_self_reference():
    article = _make_article(
        "10",
        "el presente artículo 10 establece que",
    )
    refs = extract_cross_references(article, {"10", "15"})
    assert len(refs) == 0


def test_unknown_article_ignored():
    article = _make_article(
        "10",
        "según el artículo 999 que no existe",
    )
    refs = extract_cross_references(article, {"10", "15"})
    assert len(refs) == 0


def test_multi_reference():
    article = _make_article(
        "10",
        "los artículos 5 y 15 establecen las bases",
    )
    refs = extract_cross_references(article, {"5", "10", "15"})
    assert len(refs) == 2
    target_nums = {r.target_article_num for r in refs}
    assert target_nums == {"5", "15"}


def test_context_captured():
    article = _make_article(
        "10",
        "conforme a lo establecido en el artículo 5 del presente código",
    )
    refs = extract_cross_references(article, {"5", "10"})
    assert len(refs) == 1
    assert "artículo 5" in refs[0].context


def test_enumerated_list():
    """Long enumerated list extracts all article numbers."""
    article = _make_article(
        "60",
        "previstos en los artículos 150, 167, 169, 199 Bis, 289, 290, 291, 302 y 307 de este Código",
    )
    known = {"150", "167", "169", "199 bis", "289", "290", "291", "302", "307", "60"}
    refs = extract_cross_references(article, known)
    found = {r.target_article_num for r in refs}
    assert found == {"150", "167", "169", "199 bis", "289", "290", "291", "302", "307"}


def test_enumerated_with_fractions_skipped():
    """Fracciones intercalated in lists are not treated as article numbers."""
    article = _make_article(
        "60",
        "artículos 150, 167, fracción VI, 169, 420, fracciones I, II, III y V, y 420 Bis",
    )
    known = {"150", "167", "169", "420", "420 bis", "60", "1", "2", "3", "5", "6"}
    refs = extract_cross_references(article, known)
    found = {r.target_article_num for r in refs}
    # Must detect article numbers, NOT fraction roman numerals
    assert "150" in found
    assert "167" in found
    assert "169" in found
    assert "420" in found
    assert "420 bis" in found
    # Roman numerals from fracciones should NOT appear as article refs
    assert "6" not in found  # VI
    assert "1" not in found  # I
    assert "2" not in found  # II
    assert "3" not in found  # III
    assert "5" not in found  # V


def test_single_article_still_works():
    """Regression: single 'artículo N' still works after MULTI_REF removal."""
    article = _make_article(
        "10",
        "según lo previsto en el artículo 52 del presente ordenamiento",
    )
    refs = extract_cross_references(article, {"52", "10"})
    assert len(refs) == 1
    assert refs[0].target_article_num == "52"


def test_self_code_reference():
    """'de este Código' references are intra-code (target_code_id = None)."""
    article = _make_article(
        "60",
        "previstos en los artículos 150 y 167 de este Código",
    )
    refs = extract_cross_references(article, {"150", "167", "60"})
    assert len(refs) == 2
    for ref in refs:
        assert ref.target_code_id is None


def test_enumerated_with_y():
    """Simple 'artículos X y Y' case (previously covered by MULTI_REF)."""
    article = _make_article(
        "10",
        "los artículos 5 y 15 establecen las bases",
    )
    refs = extract_cross_references(article, {"5", "10", "15"})
    assert len(refs) == 2
    target_nums = {r.target_article_num for r in refs}
    assert target_nums == {"5", "15"}


def test_enumerated_real_world():
    """Real-world text from Código Penal Federal art. 60."""
    text = (
        "En los casos de los artículos 150, 167, fracción VI, 169, 199 Bis, "
        "289, 290, 291, 292, 293, 302, 307, 323, 397, 399, 414, 415, 416, "
        "420 y 420 Bis de este Código, el mínimo y el máximo de la pena de "
        "prisión prevista para el delito cometido, podrán disminuirse en una "
        "sexta parte, cuando se acredite que el inculpado, por la comisión "
        "del delito, sufrió consecuencias graves en su persona."
    )
    article = _make_article("60", text)
    known = {
        "150", "167", "169", "199 bis", "289", "290", "291", "292", "293",
        "302", "307", "323", "397", "399", "414", "415", "416", "420",
        "420 bis", "60",
    }
    refs = extract_cross_references(article, known)
    found = {r.target_article_num for r in refs}
    expected = known - {"60"}  # all except self
    assert found == expected
