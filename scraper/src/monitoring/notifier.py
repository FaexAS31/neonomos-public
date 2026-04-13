"""
Notification system for reform alerts.

Supports:
  - Structured logging (always active)
  - Webhook notifications (optional, for Slack/email integrations)
"""

import httpx

from src.config.settings import ScraperSettings
from src.pipeline.loader import UpsertStats
from src.utils.logging import get_logger

log = get_logger(__name__)


class Notifier:
    """Sends notifications about scraping results and detected changes."""

    def __init__(self, settings: ScraperSettings):
        self.settings = settings

    async def notify_scrape_complete(
        self,
        code_id: str,
        stats: UpsertStats,
    ) -> None:
        """Notify about a completed scrape run."""
        has_changes = stats.articles_inserted > 0 or stats.articles_updated > 0

        log.info(
            "scrape_notification",
            code_id=code_id,
            has_changes=has_changes,
            inserted=stats.articles_inserted,
            updated=stats.articles_updated,
            unchanged=stats.articles_unchanged,
            errors=stats.errors_count,
        )

        if has_changes and self.settings.notify_on_change and self.settings.webhook_url:
            await self._send_webhook(
                title=f"Cambios detectados en {code_id}",
                message=(
                    f"Artículos nuevos: {stats.articles_inserted}\n"
                    f"Artículos modificados: {stats.articles_updated}\n"
                    f"Sin cambios: {stats.articles_unchanged}\n"
                    f"Errores: {stats.errors_count}"
                ),
            )

    async def notify_error(self, code_id: str, error: str) -> None:
        """Notify about a scraping error."""
        log.error("scrape_error_notification", code_id=code_id, error=error)

        if self.settings.notify_on_change and self.settings.webhook_url:
            await self._send_webhook(
                title=f"Error en scraping de {code_id}",
                message=error,
            )

    async def _send_webhook(self, title: str, message: str) -> None:
        """Send a webhook notification."""
        if not self.settings.webhook_url:
            return

        try:
            async with httpx.AsyncClient() as client:
                await client.post(
                    self.settings.webhook_url,
                    json={"title": title, "text": message},
                    timeout=10,
                )
        except Exception:
            log.exception("webhook_failed")
