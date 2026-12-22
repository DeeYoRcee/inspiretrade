/**
 * P173 — dev measurement config: the REAL app with firebase/auth + RTDB
 * aliased to the path-aware dev stub (rich fake economy at level 42) so the
 * sandbox can render authed pages (Levels rewards, Dashboard, shell pages)
 * for scroll overflow measurement and UI before/after checks. Never used
 * for builds.
 */
import { defineConfig, mergeConfig, type UserConfig } from "vite";
import base from "./vite.config";
import { fileURLToPath } from "node:url";

const mock = fileURLToPath(new URL("./client/src/dev-mocks/p173-mock-all.tsx", import.meta.url));

export default mergeConfig(
  base as UserConfig,
  defineConfig({
    resolve: {
      alias: [
        { find: /^firebase\/database$/, replacement: mock },
        { find: /^firebase\/auth$/, replacement: mock },
        { find: "@/lib/firebase", replacement: mock },
      ],
    },
  }),
);
