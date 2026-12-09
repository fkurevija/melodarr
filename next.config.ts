import type { NextConfig } from "next";

// Subpath support is resolved at runtime from BASE_PATH (see lib/navigation/base-path.ts
// and proxy.ts). Next.js basePath/assetPrefix are intentionally NOT set here:
// they would be baked into the client bundle and require a rebuild to change.
const rawBasePath = process.env.BASE_PATH?.trim();
if (rawBasePath && !rawBasePath.replace(/\/+$/, "").startsWith("/")) {
  throw new Error(`BASE_PATH must start with "/" (received "${rawBasePath}")`);
}

const nextConfig: NextConfig = {
  poweredByHeader: false,
  typedRoutes: true,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "X-Content-Type-Options",
            value: "nosniff"
          },
          {
            key: "X-Frame-Options",
            value: "DENY"
          },
          {
            key: "Strict-Transport-Security",
            value: "max-age=31536000; includeSubDomains"
          },
          {
            key: "Cross-Origin-Opener-Policy",
            value: "same-origin"
          },
          {
            key: "Cross-Origin-Resource-Policy",
            value: "same-site"
          },
          {
            key: "X-Permitted-Cross-Domain-Policies",
            value: "none"
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin"
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()"
          }
        ]
      }
    ];
  },
  images: {
    localPatterns: [
      {
        pathname: "/brands/**"
      },
      {
        pathname: "/api/image"
      }
    ]
  }
};

export default nextConfig;
