from pathlib import Path

import pytest

from src.config.codes import CodeConfig

FIXTURES_DIR = Path(__file__).parent / "fixtures"


@pytest.fixture
def penal_bc_config() -> CodeConfig:
    return CodeConfig(
        code_id="penal_bc",
        name="Codigo Penal del Estado de Baja California",
        jurisdiction="bc",
        code_type="penal",
        source="leyes_mx",
        base_url="https://leyes-mx.com/codigo_penal_baja_california",
        toc_url="https://leyes-mx.com/codigo_penal_baja_california.htm",
        article_url_template="https://leyes-mx.com/codigo_penal_baja_california/{num}.htm",
        expected_articles=358,
    )


@pytest.fixture
def sample_toc_html() -> str:
    path = FIXTURES_DIR / "leyes_mx_toc.html"
    if path.exists():
        return path.read_text(encoding="utf-8")
    # Minimal fixture for testing
    return """
    <html><body>
    <ul>
        <li><a href="/codigo_penal_baja_california/1.htm">
            <strong>Artículo 1.</strong> Principio de legalidad</a></li>
        <li><a href="/codigo_penal_baja_california/2.htm">
            <strong>Artículo 2.</strong> Principio de tipicidad</a></li>
        <li><a href="/codigo_penal_baja_california/3.htm">
            <strong>Artículo 3.</strong> Principio del bien jurídico</a></li>
        <li><a href="/codigo_penal_baja_california/320%20bis.htm">
            <strong>Artículo 320 bis.</strong> Agravante especial</a></li>
    </ul>
    </body></html>
    """


@pytest.fixture
def sample_article_html() -> str:
    path = FIXTURES_DIR / "leyes_mx_article_1.html"
    if path.exists():
        return path.read_text(encoding="utf-8")
    # Minimal fixture for testing
    return """
    <html><head><title>Código Penal Artículo 1</title></head>
    <body>
    <nav>Inicio > Baja California > Códigos > Código Penal > Artículo 1</nav>
    <h1>Código Penal Artículo 1. Principio de legalidad</h1>
    <div>
        <p>Nadie podrá ser sancionado por acciones u omisiones, si no están
        expresamente previstas como delito por las leyes vigentes al tiempo
        en que se cometieron, o si la pena o medida de seguridad no se
        encuentra establecida en ella.</p>
    </div>
    <div>Artículos Relacionados</div>
    <footer>Copyright</footer>
    </body></html>
    """
