// P185 — isolated LevelsPage visual harness: REAL project vite config (the
// tailwind pipeline included) + stub aliases + a lib entry.
import { build, mergeConfig, loadConfigFromFile } from "vite";

const real = await loadConfigFromFile({ command: "build", mode: "production" }, "/home/z/my-project/vite.config.ts");
const cfg = mergeConfig(real.config, {
  logLevel: "error",
  resolve: {
    alias: {
      "@/hooks/use-economy": "/home/z/my-project/scripts/p185-stubs/stubs.tsx",
      "@/hooks/use-toast": "/home/z/my-project/scripts/p185-stubs/stubs.tsx",
      "@/lib/api": "/home/z/my-project/scripts/p185-stubs/stubs.tsx",
      "@/lib/profile-backgrounds": "/home/z/my-project/scripts/p185-stubs/stubs.tsx",
    },
  },
  define: { "process.env.NODE_ENV": '"production"' },
  build: {
    outDir: "/tmp/p185-visual/out", emptyOutDir: true,
    lib: { entry: "/home/z/my-project/scripts/p185-stubs/entry.tsx", name: "p185v", formats: ["iife"], fileName: () => "p185v.js" },
  },
});
await build(cfg);
console.log("built");
