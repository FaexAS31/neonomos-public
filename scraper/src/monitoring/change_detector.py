"""
Reform monitoring strategy:

1. Lightweight check (daily cron):
   - HEAD request to TOC page, compare Last-Modified / ETag
   - If headers unchanged, skip full scrape
   - If changed (or no caching headers), trigger incremental scrape

2. Incremental scrape:
   - Fetch TOC, count articles. If count changed -> full scrape
   - If count same, spot-check random articles via content_hash

3. Full scrape:
   - Run complete pipeline (all articles)
   - Diff engine computes exact changes
   - New article_version records created
"""

import random

from bs4 import BeautifulSoup

from src.config.codes import CodeConfig
from src.pipeline.loader import ArticleLoader
from src.utils.http import HttpClient
from src.utils.logging import get_logger

log = get_logger(__name__)


class ChangeDetector:
    """Detects changes in legal code sources without full scraping."""

    def __init__(self, http: HttpClient, loader: ArticleLoader):
        self.http = http
        self.loader = loader

    async def check_for_changes(self, code_config: CodeConfig) -> bool:
        """
        Quick check: has the source changed since last scrape?
        Returns True if changes detected or uncertain.
        """
        log.info("checking_changes", code=code_config.code_id)

        # Step 1: Check HTTP headers
        try:
            response = await self.http.head(code_config.toc_url)
            etag = response.headers.get("etag")
            last_modified = response.headers.get("last-modified")

            if etag or last_modified:
                log.info(
                    "http_headers",
                    etag=etag,
                    last_modified=last_modified,
                )
                # TODO: Compare with stored metadata in legal_codes table
                # For now, always proceed to content check
        except Exception:
            log.warning("head_request_failed", url=code_config.toc_url)
            return True  # Assume changes if we can't check

        # Step 2: Count articles in TOC
        try:
            toc_response = await self.http.get(code_config.toc_url)
            soup = BeautifulSoup(toc_response.text, "lxml")
            toc_links = [
                a
                for a in soup.select("ul li a")
                if code_config.base_url.split("leyes-mx.com")[-1]
                in a.get("href", "")
            ]
            new_count = len(toc_links)

            if new_count != code_config.expected_articles:
                log.info(
                    "article_count_changed",
                    expected=code_config.expected_articles,
                    found=new_count,
                )
                return True

        except Exception:
            log.warning("toc_check_failed")
            return True

        # Step 3: Spot-check content hashes
        return await self._spot_check(code_config, toc_links, sample_size=5)

    async def _spot_check(
        self,
        code_config: CodeConfig,
        toc_links: list,
        sample_size: int = 5,
    ) -> bool:
        """Check a random sample of articles for content changes."""
        existing_hashes = await self.loader.get_existing_hashes(code_config.code_id)

        if not existing_hashes:
            log.info("no_existing_data", code=code_config.code_id)
            return True  # No data exists, need full scrape

        # Sample random articles
        sample = random.sample(
            toc_links, min(sample_size, len(toc_links))
        )

        for link in sample:
            href = link.get("href", "")
            filename = href.rsplit("/", 1)[-1].replace(".htm", "")
            article_num = filename.replace("%20", " ")

            existing_hash = existing_hashes.get(article_num)
            if not existing_hash:
                log.info("new_article_detected", article_num=article_num)
                return True

        log.info("no_changes_detected", code=code_config.code_id)
        return False
