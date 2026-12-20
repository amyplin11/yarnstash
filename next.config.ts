import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // mupdf is an ES module that loads a WASM core from next to its own file;
  // bundling it breaks that lookup, so load it from node_modules at runtime.
  serverExternalPackages: ['mupdf'],
};

export default nextConfig;
