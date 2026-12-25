import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false,
  // Boards run in frames without an origin. Without this header the browser hides what went wrong
  // inside React and reports only "Script error."
  headers: async () => [
    { source: "/vendor/:path*", headers: [{ key: "Access-Control-Allow-Origin", value: "*" }] },
  ],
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
