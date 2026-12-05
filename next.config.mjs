const CSP = [
  "default-src 'self'",
  // Next.js needs inline scripts.
  // js.securepro.xyz = Sudo's "Secure Proxy": it draws a virtual card's number inside its own frame, so the number never touches our server.
  "script-src 'self' 'unsafe-inline' https://js.securepro.xyz",
  "frame-src https://js.securepro.xyz https://*.securepro.xyz https://*.verygoodvault.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: blob: https://*.reloadly.com https://*.public.blob.vercel-storage.com https:",
  "connect-src 'self'",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  // Only on Vercel (https); a local http test server would break with it.
  process.env.VERCEL ? "upgrade-insecure-requests" : "",
].filter(Boolean).join("; ");

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  serverExternalPackages: ["pg", "bcryptjs"],
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()" },
          // Always use https on this domain (browsers remember it for 2 years).
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
          { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
          // Where the page may load things from. Blocks injected scripts from other sites, framing, and form hijacking.
          { key: "Content-Security-Policy", value: CSP },
        ],
      },
    ];
  },
};
export default nextConfig;
