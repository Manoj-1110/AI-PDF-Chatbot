import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // pdf-parse's pdfjs-dist dependency breaks when webpack bundles it for RSC
  // ("Object.defineProperty called on non-object") — run it as a native
  // Node require instead.
  serverExternalPackages: ["pdf-parse"],
};

export default nextConfig;
