/**
 * P169 — dev measurement config: the REAL app with firebase/auth + RTDB
 * aliased to dev-only stubs so the sandbox can render the authed shell
 * (ThemeBackdrop canvas scenes, glass layers, authed page transitions)
 * for before/after performance measurement. Never used for builds.
 */
import { defineConfig, mergeConfig, type UserConfig } from "vite";
import base from "./vite.config";
import { fileURLToPath } from "node:url";

const mock = fileURLToPath(new URL("./client/src/dev-mocks/p169-mock-all.tsx", import.meta.url));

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
