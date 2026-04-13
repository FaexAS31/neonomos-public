from dataclasses import dataclass
from pathlib import Path

import yaml


@dataclass(frozen=True)
class CodeConfig:
    """Configuration for a single legal code."""

    code_id: str
    name: str
    jurisdiction: str
    code_type: str
    source: str
    base_url: str
    toc_url: str
    article_url_template: str
    expected_articles: int
    hierarchy_pattern: str = "standard"
    pdf_url: str = ""


def load_jurisdiction_codes(yaml_path: Path) -> list[CodeConfig]:
    """Load code configurations from a jurisdiction YAML file."""
    with open(yaml_path) as f:
        data = yaml.safe_load(f)

    jurisdiction = data["jurisdiction"]
    codes: list[CodeConfig] = []

    for entry in data["codes"]:
        codes.append(
            CodeConfig(
                code_id=entry["code_id"],
                name=entry["name"],
                jurisdiction=jurisdiction,
                code_type=entry["code_type"],
                source=entry.get("source", "leyes_mx"),
                base_url=entry["base_url"],
                toc_url=entry["toc_url"],
                article_url_template=entry["article_url_template"],
                expected_articles=entry.get("expected_articles", 0),
                hierarchy_pattern=entry.get("hierarchy_pattern", "standard"),
                pdf_url=entry.get("pdf_url", ""),
            )
        )

    return codes


def load_all_codes(config_dir: Path | None = None) -> dict[str, CodeConfig]:
    """Load all code configurations from all jurisdiction YAML files."""
    if config_dir is None:
        config_dir = Path(__file__).parent

    registry: dict[str, CodeConfig] = {}
    for yaml_file in config_dir.glob("codes_*.yaml"):
        for code in load_jurisdiction_codes(yaml_file):
            registry[code.code_id] = code

    return registry
