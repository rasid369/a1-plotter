import type { NextConfig } from "next";

const buildTarget = process.env.BUILD_TARGET ?? "desktop";
const isWeb = buildTarget === "web";
const basePath = isWeb ? (process.env.NEXT_PUBLIC_BASE_PATH ?? "") : "";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=()",
  },
];

const nextConfig: NextConfig = {
  output: isWeb ? "export" : "standalone",
  ...(isWeb
    ? {
        trailingSlash: true,
        images: { unoptimized: true },
        ...(basePath ? { basePath } : {}),
      }
    : {
        // Cache Components and partial prefetching do not support `output: "export"`.
        cacheComponents: true,
        partialPrefetching: true,
      }),
  env: {
    NEXT_PUBLIC_APP_MODE: buildTarget,
    NEXT_PUBLIC_BASE_PATH: basePath,
  },
  reactStrictMode: true,
  poweredByHeader: false,
  compress: true,
  productionBrowserSourceMaps: false,
  serverExternalPackages: ["mqtt", "basic-ftp"],
  compiler: {
    removeConsole: { exclude: ["error", "warn"] },
  },
  experimental: {
    optimizePackageImports: ["lucide-react"],
  },
  ...(!isWeb
    ? {
        async headers() {
          return [
            { source: "/:path*", headers: securityHeaders },
            {
              source: "/api/:path*",
              headers: [{ key: "Cache-Control", value: "no-store" }],
            },
          ];
        },
      }
    : {}),
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
