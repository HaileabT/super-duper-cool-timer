import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // lets a second dev server (the demo) run next to the main one without sharing a build folder
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
};

export default nextConfig;
