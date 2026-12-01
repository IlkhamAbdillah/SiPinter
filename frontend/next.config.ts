import type { NextConfig } from "next";

// Server-side address of the Express API (never exposed to the browser).
// In production Nginx routes /api/* to Express directly; this rewrite covers local development
// and any deployment where Next.js is the only public entry point.
const apiInternalUrl = process.env.API_INTERNAL_URL ?? "http://localhost:4000";

const nextConfig: NextConfig = {
  // Emits .next/standalone (server.js + only the node_modules it needs) for a small Docker image.
  output: "standalone",
  // frontend/ is its own project; don't let Next.js treat the repository root as the workspace root.
  outputFileTracingRoot: __dirname,
  experimental: {
    // The /api rewrite buffers request bodies and cuts them at 10 MB by default, which breaks
    // answer-sheet ZIP uploads (up to 100 MB) in development. Production uploads go through
    // nginx straight to Express and are not affected.
    middlewareClientMaxBodySize: "110mb",
  },
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${apiInternalUrl}/api/:path*` }];
  },
};

export default nextConfig;
