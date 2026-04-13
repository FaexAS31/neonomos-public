import re
import unicodedata


def normalize_whitespace(text: str) -> str:
    """Collapse multiple whitespace characters into single spaces, strip edges."""
    return re.sub(r"\s+", " ", text).strip()


def normalize_newlines(text: str) -> str:
    """Normalize line breaks: collapse 3+ newlines into 2, normalize \\r\\n."""
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def strip_html_tags(html: str) -> str:
    """Remove HTML tags, preserving text content."""
    return re.sub(r"<[^>]+>", "", html)


def normalize_unicode(text: str) -> str:
    """Normalize unicode to NFC form for consistent hashing."""
    return unicodedata.normalize("NFC", text)


def clean_article_content(raw_html: str) -> str:
    """Full pipeline: strip HTML, normalize unicode, normalize whitespace."""
    text = strip_html_tags(raw_html)
    text = normalize_unicode(text)
    text = normalize_newlines(text)
    return text
