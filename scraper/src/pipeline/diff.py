"""
Change detection via content hashing.

Strategy:
  1. Before scraping, fetch existing {article_num: content_hash} from DB
  2. After scraping, compute SHA-256 of each article's content
  3. Compare: same hash = unchanged, different hash = modified, no existing = added
  4. Articles in DB but not in scrape = potentially deleted (flagged, not auto-removed)
"""

import difflib

from src.models.article import ParsedArticle
from src.models.diff import ArticleDiff, ChangeType


class DiffEngine:
    """Computes diffs between scraped articles and existing database state."""

    def compute_diffs(
        self,
        scraped: list[ParsedArticle],
        existing_hashes: dict[str, str],
        code_id: str = "",
    ) -> list[ArticleDiff]:
        """
        Compare scraped articles against existing content hashes.
        Returns a list of ArticleDiff for each scraped article plus
        any detected deletions.

        Args:
            code_id: Explicit code_id for deletion diffs (avoids IndexError
                     when scraped list is empty).
        """
        diffs: list[ArticleDiff] = []
        scraped_nums: set[str] = set()
        resolved_code_id = code_id or (scraped[0].code_id if scraped else "")

        for article in scraped:
            scraped_nums.add(article.article_num)
            existing_hash = existing_hashes.get(article.article_num)

            if existing_hash is None:
                diffs.append(
                    ArticleDiff(
                        article_num=article.article_num,
                        code_id=article.code_id,
                        change_type=ChangeType.ADDED,
                        new_content=article.content,
                    )
                )
            elif existing_hash != article.content_hash:
                diffs.append(
                    ArticleDiff(
                        article_num=article.article_num,
                        code_id=article.code_id,
                        change_type=ChangeType.MODIFIED,
                        new_content=article.content,
                    )
                )
            else:
                diffs.append(
                    ArticleDiff(
                        article_num=article.article_num,
                        code_id=article.code_id,
                        change_type=ChangeType.UNCHANGED,
                    )
                )

        # Detect deletions (articles in DB but not scraped)
        for num in existing_hashes:
            if num not in scraped_nums:
                diffs.append(
                    ArticleDiff(
                        article_num=num,
                        code_id=resolved_code_id,
                        change_type=ChangeType.DELETED,
                    )
                )

        return diffs

    def compute_textual_diff(
        self,
        old_content: str,
        new_content: str,
    ) -> str:
        """Generate a unified diff between old and new content."""
        old_lines = old_content.splitlines(keepends=True)
        new_lines = new_content.splitlines(keepends=True)
        diff = difflib.unified_diff(
            old_lines,
            new_lines,
            fromfile="anterior",
            tofile="actual",
            lineterm="",
        )
        return "".join(diff)

    def summary(self, diffs: list[ArticleDiff]) -> dict[str, int]:
        """Return counts by change type."""
        counts: dict[str, int] = {}
        for d in diffs:
            key = d.change_type.value
            counts[key] = counts.get(key, 0) + 1
        return counts
