// P182 — rings visual harness: renders all 5 RingArt defs around an avatar
// circle in a real browser (screenshot → visual verification).
import { build } from "vite";

await build({
  root: "/home/z/my-project",
  configFile: false,
  logLevel: "error",
  esbuild: { jsx: "automatic" },
  resolve: {
    // mirror the REAL vite.config.ts extension order (.tsx/.ts first) — the
    // repo keeps stale compiled .js twins in shared/, and the default order
    // (which prefers .js) would silently load the pre-P181 frames catalog.
    extensions: [".tsx", ".ts", ".jsx", ".js", ".json"],
    alias: {
      "@shared": "/home/z/my-project/shared",
      "@": "/home/z/my-project/client/src",
    },
  },
  build: {
    outDir: "/tmp/p182-rings",
    emptyOutDir: true,
    lib: {
      entry: "/home/z/my-project/scripts/p182-rings-entry.tsx",
      name: "p182rings",
      formats: ["iife"],
      fileName: () => "p182rings.js",
    },
  },
});
console.log("built /tmp/p182-rings/p182rings.js");
