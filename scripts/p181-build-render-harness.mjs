// P181 — real render harness: builds a tiny page that imports THE shipped
// generator (client/src/lib/partner-banner.ts) and renders all 4 templates.
import { build } from "vite";

await build({
  root: "/home/z/my-project",
  configFile: false,
  logLevel: "error",
  build: {
    outDir: "/tmp/p181-render",
    emptyOutDir: true,
    lib: {
      entry: "/home/z/my-project/scripts/p181-render-entry.ts",
      name: "p181render",
      formats: ["iife"],
      fileName: () => "p181render.js",
    },
    rollupOptions: { output: { extend: true } },
  },
});
console.log("built /tmp/p181-render/p181render.js");
