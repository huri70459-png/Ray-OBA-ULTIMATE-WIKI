import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["127.0.0.1", "*.vercel.run", "*.p2.mlaiworld.com"],
  output: "standalone",
  serverExternalPackages: ["espeak-ng"],
  /* config options here */
  typescript: {
    ignoreBuildErrors: true,
  },
  reactStrictMode: false,
  async rewrites() {
    return [
      { source: "/apps/:app", destination: "/apps/:app/index.html" },
    ];
  },
};

export default nextConfig;
