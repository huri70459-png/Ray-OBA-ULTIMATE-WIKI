import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["127.0.0.1", "*.vercel.run", "*.p2.mlaiworld.com"],
  output: "standalone",
  serverExternalPackages: ["espeak-ng"],
  reactStrictMode: true,
  async rewrites() {
    return [
      { source: "/apps/:app", destination: "/apps/:app/index.html" },
    ];
  },
  async headers() {
    return [{
      source: "/(.*)",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        { key: "X-Frame-Options", value: "SAMEORIGIN" },
        { key: "Content-Security-Policy", value: [
          "default-src 'self'",
          "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
          "style-src 'self' 'unsafe-inline'",
          "img-src 'self' data: blob: https:",
          "font-src 'self' data:",
          "connect-src 'self'",
          "frame-src 'self' https:",
          "base-uri 'self'",
          "form-action 'self'",
        ].join("; ") },
      ],
    }];
  },
};

export default nextConfig;
