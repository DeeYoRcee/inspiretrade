import { build } from "vite";
await build({
  root: "/home/z/my-project", configFile: false, logLevel: "error",
  esbuild: { jsx: "automatic" },
  resolve: {
    extensions: [".tsx", ".ts", ".jsx", ".js", ".json"],
    alias: {
      "@shared": "/home/z/my-project/shared",
      "@": "/home/z/my-project/client/src",
      "@/hooks/use-auth": "/home/z/my-project/scripts/p184-stubs/stubs.tsx",
      "@/hooks/use-premium": "/home/z/my-project/scripts/p184-stubs/stubs.tsx",
      "@/hooks/use-admin": "/home/z/my-project/scripts/p184-stubs/stubs.tsx",
      "@/hooks/use-toast": "/home/z/my-project/scripts/p184-stubs/stubs.tsx",
      "@/lib/theme-context": "/home/z/my-project/scripts/p184-stubs/stubs.tsx",
      "@/lib/api": "/home/z/my-project/scripts/p184-stubs/stubs.tsx",
      "wouter": "/home/z/my-project/scripts/p184-stubs/stubs.tsx",
    },
  },
  define: { "process.env.NODE_ENV": '"production"' },
  build: { outDir: "/tmp/p184-stubs/out", emptyOutDir: true, lib: { entry: "/home/z/my-project/scripts/p184-stubs/entry.tsx", name: "p184tf", formats: ["iife"], fileName: () => "p184tf.js" } },
});
console.log("built");
