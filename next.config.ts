import type { NextConfig } from "next";

// GitHub Pages serves static files under /<repository>; Docker runs the standalone server.
const pages = process.env.GITHUB_PAGES === "true";
const config: NextConfig = pages
  ? { output: "export", basePath: process.env.PAGES_BASE_PATH || "" }
  : { output: "standalone" };
export default config;
