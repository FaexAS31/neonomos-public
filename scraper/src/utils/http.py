import asyncio
import time
from urllib.parse import urlparse

import httpx
from tenacity import (
    retry,
    retry_if_exception,
    stop_after_attempt,
    wait_exponential,
)

from src.config.settings import ScraperSettings
from src.utils.logging import get_logger

log = get_logger(__name__)

# Retry on network/timeout errors AND on 429/503 server responses
_RETRYABLE_STATUS_CODES = {429, 503}


def _is_retryable(exc: BaseException) -> bool:
    """Determine if an exception should trigger a retry."""
    if isinstance(exc, (httpx.TimeoutException, httpx.NetworkError)):
        return True
    if isinstance(exc, httpx.HTTPStatusError):
        return exc.response.status_code in _RETRYABLE_STATUS_CODES
    return False


class HttpClient:
    """HTTP client with per-domain rate limiting, retries, and connection pooling."""

    def __init__(self, settings: ScraperSettings):
        self.settings = settings
        self._client = httpx.AsyncClient(
            timeout=httpx.Timeout(settings.request_timeout_seconds),
            headers={"User-Agent": settings.user_agent},
            follow_redirects=True,
            limits=httpx.Limits(max_connections=5, max_keepalive_connections=2),
        )
        # Per-domain rate limiting to avoid overwhelming government servers
        self._domain_last_request: dict[str, float] = {}
        # Circuit breaker: consecutive failures per domain
        self._domain_failures: dict[str, int] = {}
        self._domain_backoff_until: dict[str, float] = {}

    async def _rate_limit(self, url: str) -> None:
        """Enforce minimum delay between requests per domain, with circuit breaker."""
        domain = urlparse(url).netloc

        # Circuit breaker check
        backoff_until = self._domain_backoff_until.get(domain, 0)
        if time.monotonic() < backoff_until:
            wait_time = backoff_until - time.monotonic()
            log.warning("circuit_breaker_active", domain=domain, wait_seconds=round(wait_time))
            await asyncio.sleep(wait_time)

        last = self._domain_last_request.get(domain, 0)
        elapsed = time.monotonic() - last
        remaining = self.settings.request_delay_seconds - elapsed
        if remaining > 0:
            await asyncio.sleep(remaining)
        self._domain_last_request[domain] = time.monotonic()

    def _record_success(self, url: str) -> None:
        """Reset failure counter for domain on success."""
        domain = urlparse(url).netloc
        self._domain_failures.pop(domain, None)

    def _record_failure(self, url: str) -> None:
        """Increment failure counter; activate circuit breaker after 5 consecutive failures."""
        domain = urlparse(url).netloc
        count = self._domain_failures.get(domain, 0) + 1
        self._domain_failures[domain] = count
        if count >= 5:
            backoff_seconds = min(300, 60 * (count - 4))  # 60s, 120s, 180s... up to 5min
            self._domain_backoff_until[domain] = time.monotonic() + backoff_seconds
            log.warning(
                "circuit_breaker_tripped",
                domain=domain,
                consecutive_failures=count,
                backoff_seconds=backoff_seconds,
            )

    @retry(
        stop=stop_after_attempt(3),
        wait=wait_exponential(multiplier=2, min=2, max=30),
        retry=retry_if_exception(_is_retryable),
    )
    async def get(self, url: str) -> httpx.Response:
        """GET request with per-domain rate limiting and retries."""
        await self._rate_limit(url)
        try:
            response = await self._client.get(url)
            response.raise_for_status()
            self._record_success(url)
            return response
        except Exception:
            self._record_failure(url)
            raise

    @retry(
        stop=stop_after_attempt(3),
        wait=wait_exponential(multiplier=2, min=2, max=30),
        retry=retry_if_exception(_is_retryable),
    )
    async def head(self, url: str) -> httpx.Response:
        """HEAD request with per-domain rate limiting and retries."""
        await self._rate_limit(url)
        try:
            response = await self._client.head(url)
            response.raise_for_status()
            self._record_success(url)
            return response
        except Exception:
            self._record_failure(url)
            raise

    @retry(
        stop=stop_after_attempt(3),
        wait=wait_exponential(multiplier=2, min=2, max=30),
        retry=retry_if_exception(_is_retryable),
    )
    async def post(self, url: str, **kwargs) -> httpx.Response:
        """POST request with per-domain rate limiting and retries."""
        await self._rate_limit(url)
        try:
            response = await self._client.post(url, **kwargs)
            response.raise_for_status()
            self._record_success(url)
            return response
        except Exception:
            self._record_failure(url)
            raise

    async def close(self) -> None:
        await self._client.aclose()

    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        await self.close()
