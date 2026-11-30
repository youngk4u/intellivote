/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  async rewrites() {
    return [{ source: "/", destination: "/landing.html" }];
  },
  experimental: {
    serverActions: { allowedOrigins: ["localhost:3000"] },
    // Disable Next.js Router Cache for dynamic routes. Without this, the
    // back button serves an in-memory RSC payload from the LAST render —
    // so users see a stale home page after navigating away even though
    // our fetches are no-store. dynamic=0 forces a fresh render on every
    // back navigation; static=0 same for static segments. Costs a bit of
    // navigation latency but the data is always current.
    //
    // Available since Next 14.2 — earlier versions ignore these silently.
    staleTimes: { dynamic: 0, static: 0 },
  },
  webpack(config) {
    config.resolve.extensionAlias = { ...config.resolve.extensionAlias, ".js": [".js", ".ts", ".tsx"] };
    return config;
  },
  transpilePackages: ["@iv/api-client", "@iv/types"],
};
export default nextConfig;
