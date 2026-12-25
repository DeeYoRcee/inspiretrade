// P184 — build the prestige/landing visual harness bundle.
import { build } from "vite";
await build({
  root: "/home/z/my-project",
  configFile: false,
  logLevel: "error",
  esbuild: { jsx: "automatic" },
  resolve: {
    extensions: [".tsx", ".ts", ".jsx", ".js", ".json"],
    alias: { "@shared": "/home/z/my-project/shared", "@": "/home/z/my-project/client/src" },
  },
  build: {
    outDir: "/tmp/p184-visual",
    emptyOutDir: true,
    lib: { entry: "/home/z/my-project/scripts/p184-prestige-landing-entry.tsx", name: "p184v", formats: ["iife"], fileName: () => "p184v.js" },
  },
});
console.log("built /tmp/p184-visual/p184v.js");
