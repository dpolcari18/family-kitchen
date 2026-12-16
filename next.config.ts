import type { NextConfig } from "next";

// The Content-Security-Policy is set per request in src/proxy.ts.
const securityHeaders = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  // Never tell other sites which page someone came from (invite links are secret).
  { key: "Referrer-Policy", value: "same-origin" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), browsing-topics=()" },
];

const nextConfig: NextConfig = {
  // Every page is private, so nothing is prerendered or cached.
  poweredByHeader: false,
  headers: async () => [{ source: "/:path*", headers: securityHeaders }],
  experimental: {
    // Room for one recipe photo, which the browser has already shrunk (see src/lib/photo-limits.ts).
    serverActions: { bodySizeLimit: "3mb" },
  },
  turbopack: {
    root: import.meta.dirname,
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
