import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  output: "standalone",
  // Loads its WebAssembly from its own folder, so it must not be bundled.
  serverExternalPackages: ["heic-decode", "libheif-js"],
  // The standalone folder can also migrate the database and add accounts.
  outputFileTracingIncludes: {
    "/healthz": [
      "drizzle/**/*",
      "lib/**/*.ts",
      "scripts/{migrate,user}.ts",
      "node_modules/{better-sqlite3,drizzle-orm,zod}/**/*.{js,json,node}",
    ],
  },
  allowedDevOrigins: process.env.DEV_ORIGINS?.split(",").map((s) => s.trim()),
  poweredByHeader: false,
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "same-origin" },
        { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
      ],
    },
  ],
}

export default nextConfig
