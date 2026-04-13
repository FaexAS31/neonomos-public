from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings

# Resolve .env at the project root (parent of scraper/)
_ENV_FILE = Path(__file__).resolve().parents[3] / ".env"


class ScraperSettings(BaseSettings):
    """Central configuration, reads from project root .env (same env as Next.js app)."""

    # Database
    database_url: str = Field(alias="DATABASE_URL")

    # OpenAI
    openai_api_key: str | None = Field(default=None, alias="OPENAI_API_KEY")
    embedding_model: str = "text-embedding-3-small"
    embedding_batch_size: int = 100

    # HTTP
    request_delay_seconds: float = Field(default=1.0, alias="SCRAPER_REQUEST_DELAY")
    max_retries: int = Field(default=3, alias="SCRAPER_MAX_RETRIES")
    request_timeout_seconds: float = Field(default=30.0, alias="SCRAPER_REQUEST_TIMEOUT")
    user_agent: str = "Neonomos-Scraper/0.1 (+https://neonomos.com)"

    # Scraping
    default_jurisdiction: str = "bc"

    # Monitoring
    notify_on_change: bool = Field(default=False, alias="SCRAPER_NOTIFY_ON_CHANGE")
    webhook_url: str | None = Field(default=None, alias="SCRAPER_WEBHOOK_URL")

    model_config = {"env_file": str(_ENV_FILE), "extra": "ignore"}
