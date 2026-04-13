from dataclasses import dataclass, field
from enum import Enum


class ChangeType(Enum):
    ADDED = "added"
    MODIFIED = "modified"
    DELETED = "deleted"
    HIERARCHY_CHANGED = "hierarchy_changed"
    UNCHANGED = "unchanged"


@dataclass
class ArticleDiff:
    article_num: str
    code_id: str
    change_type: ChangeType
    old_content: str | None = None
    new_content: str | None = None
    changed_fields: dict | None = field(default_factory=lambda: None)


@dataclass
class CrossReference:
    """A cross-reference from one article to another."""

    source_article_num: str
    target_article_num: str
    context: str = ""
    target_code_id: str | None = None  # None = same code
    category: str = "remision"  # remision | sancion | procedimiento | definicion | dependencia
