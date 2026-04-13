from src.parsers.hierarchy import HierarchyMapping, HierarchyRange, HierarchyTracker


def test_tracker_initial_state():
    tracker = HierarchyTracker()
    state = tracker.get_state()
    assert state.book == "Libro Primero"
    assert state.title == "Título I"
    assert state.chapter == "Capítulo I"


def test_tracker_book():
    tracker = HierarchyTracker()
    result = tracker.process_line("LIBRO SEGUNDO")
    assert result == "book"
    assert tracker.get_state().book == "Libro Segundo"


def test_tracker_title():
    tracker = HierarchyTracker()
    result = tracker.process_line("TÍTULO II - De las Penas")
    assert result == "title"
    assert tracker.get_state().title == "Título II - De las Penas"


def test_tracker_chapter():
    tracker = HierarchyTracker()
    result = tracker.process_line("CAPÍTULO III - Aplicación de la Ley")
    assert result == "chapter"
    assert tracker.get_state().chapter == "Capítulo III - Aplicación de la Ley"


def test_tracker_article():
    tracker = HierarchyTracker()
    result = tracker.process_line("ARTÍCULO 1.- Principio de legalidad")
    assert result == "article"


def test_tracker_regular_line():
    tracker = HierarchyTracker()
    result = tracker.process_line("contenido regular del artículo")
    assert result is None


def test_mapping_lookup():
    mapping = HierarchyMapping(
        code_id="penal_bc",
        ranges=[
            HierarchyRange(
                start=1,
                end=12,
                book="Libro Primero",
                title="Título I",
                chapter="Capítulo I",
            ),
            HierarchyRange(
                start=13,
                end=25,
                book="Libro Primero",
                title="Título II",
                chapter="Capítulo I",
            ),
        ],
    )

    state = mapping.get_hierarchy("1")
    assert state.book == "Libro Primero"
    assert state.title == "Título I"

    state = mapping.get_hierarchy("15")
    assert state.title == "Título II"


def test_mapping_bis_suffix():
    mapping = HierarchyMapping(
        code_id="penal_bc",
        ranges=[
            HierarchyRange(
                start=320,
                end=330,
                book="Libro Segundo",
                title="Título III",
                chapter="Capítulo I",
            ),
        ],
    )

    # "320 bis" should match range 320-330
    state = mapping.get_hierarchy("320 bis")
    assert state.book == "Libro Segundo"
