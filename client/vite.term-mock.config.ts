/** P112 dev-only vite config — runs the REAL app with a mocked firebase/auth
 *  so terminal render crashes reproduce in a real browser. NOT used for
 *  builds; the production config is vite.config.ts (untouched). */
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";

export default defineConfig({
  root: __dirname,
  plugins: [react()],
  resolve: {
    // same extension order as the production config — stale .js twins must
    // never shadow the .ts sources
    extensions: [".tsx", ".ts", ".jsx", ".js", ".json"],
    alias: {
      "@": path.resolve(__dirname, "src"),
      "@shared": path.resolve(__dirname, "../shared"),
      "@/lib/firebase": path.resolve(__dirname, "src/dev-mocks/mock-firebase.ts"),
      "firebase/database": path.resolve(__dirname, "src/dev-mocks/mock-firebase.ts"),
      "firebase/auth": path.resolve(__dirname, "src/dev-mocks/mock-firebase.ts"),
      "@/hooks/use-auth": path.resolve(__dirname, "src/dev-mocks/mock-use-auth.tsx"),
    },
  },
  server: { port: 5201, strictPort: true },
});
