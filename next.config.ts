import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // mupdf is an ES module that loads a WASM core from next to its own file;
  // bundling it breaks that lookup, so load it from node_modules at runtime.
  serverExternalPackages: ['mupdf'],
  // sharp's native binary loads libvips from a sibling package at runtime, and
  // the build doesn't notice that file. Without it every route that imports
  // sharp can crash on Vercel, though it works locally.
  outputFileTracingIncludes: {
    '/api/patterns/**': ['./node_modules/@img/sharp-libvips-linux-*/**/*'],
  },
};

export default nextConfig;
