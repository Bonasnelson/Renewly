import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

// A static policy, so pages stay static: without a per-request nonce, Next needs 'unsafe-inline'.
// The accounts.google.com/gsi entries are the ones Google sign-in asks for, challenges.cloudflare.com
// the ones the bot check (Turnstile) asks for.
function securityHeaders(dev: boolean) {
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""} https://accounts.google.com/gsi/client https://challenges.cloudflare.com`,
    "style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style",
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self' https://accounts.google.com/gsi/",
    "frame-src https://accounts.google.com/gsi/ https://challenges.cloudflare.com",
    "object-src 'none'",
    "base-uri 'self'",
    // The full-page Google button may navigate from our page.
    "form-action 'self' https://accounts.google.com",
    "frame-ancestors 'none'",
  ].join("; ");

  return Object.entries({
    "Content-Security-Policy": csp,
    "Cross-Origin-Opener-Policy": "same-origin-allow-popups",
    // Google asks for the looser value when testing on http://localhost.
    "Referrer-Policy": dev ? "no-referrer-when-downgrade" : "strict-origin-when-cross-origin",
    "Strict-Transport-Security": "max-age=63072000",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  }).map(([key, value]) => ({ key, value }));
}

const config: NextConfig = {
  // An attachment is at most 4 MB (lib/documents/file.ts) and travels through a server action, whose
  // limit is 1 MB unless raised. The host accepts no more than about this.
  experimental: { serverActions: { bodySizeLimit: "4.5mb" } },
  async headers() {
    return [
      { source: "/(.*)", headers: securityHeaders(process.env.NODE_ENV === "development") },
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache" }] },
    ];
  },
};

export default createNextIntlPlugin()(config);
