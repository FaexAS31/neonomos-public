import * as Sentry from "@sentry/nextjs";

Sentry.init({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,

  // Only send errors in production
  enabled: process.env.NODE_ENV === "production",

  // Sample 100% of errors, 10% of transactions
  tracesSampleRate: 0.1,

  // Don't capture console breadcrumbs to reduce noise
  integrations: (defaults) =>
    defaults.filter((i) => i.name !== "Breadcrumbs"),

  // Ignore common non-actionable errors
  ignoreErrors: [
    "ResizeObserver loop",
    "Non-Error promise rejection",
    "AbortError",
    "cancelled",
  ],
});
