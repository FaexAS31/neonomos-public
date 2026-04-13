from src.parsers.article import normalize_article_num, sort_key


def test_normalize_simple():
    assert normalize_article_num("42") == "42"
    assert normalize_article_num(" 42 ") == "42"


def test_normalize_bis():
    assert normalize_article_num("320 BIS") == "320 bis"
    assert normalize_article_num("320  bis") == "320 bis"
    assert normalize_article_num("320 Bis") == "320 bis"


def test_normalize_ter():
    assert normalize_article_num("320 TER") == "320 ter"


def test_normalize_quater():
    assert normalize_article_num("320 QUATER") == "320 quater"


def test_normalize_compound_suffix():
    assert normalize_article_num("135 BIS 1") == "135 bis 1"
    assert normalize_article_num("135 Bis 2") == "135 bis 2"
    assert normalize_article_num("175 QUINQUIES") == "175 quinquies"
    assert normalize_article_num("208 SEXTUS") == "208 sextus"
    assert normalize_article_num("342 QUINQIES") == "342 quinqies"


def test_normalize_ordinal():
    """Federal codes use ordinal notation: 1o, 2o, 3o. Bis, etc."""
    assert normalize_article_num("1o") == "1"
    assert normalize_article_num("3o") == "3"
    assert normalize_article_num("1o.") == "1"
    assert normalize_article_num("3o. Bis") == "3 bis"
    assert normalize_article_num("3o. Ter") == "3 ter"
    assert normalize_article_num("6o.") == "6"


def test_normalize_transitorio():
    assert normalize_article_num("TRANSITORIO 1") == "TRANSITORIO 1"


def test_sort_key():
    nums = ["320 bis", "1", "42", "320", "TRANSITORIO 1"]
    sorted_nums = sorted(nums, key=sort_key)
    assert sorted_nums == ["1", "42", "320", "320 bis", "TRANSITORIO 1"]
