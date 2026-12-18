// dev-only: build the multichart harness page alongside the app for
// headless verification (never used for production deploys)
import baseConfig from "../vite.config.ts";

export default {
  ...baseConfig,
  build: {
    ...(baseConfig.build || {}),
    outDir: "/tmp/harness-dist",
    emptyOutDir: true,
    rollupOptions: {
      ...(baseConfig.build?.rollupOptions || {}),
      input: {
        main: new URL("../client/index.html", import.meta.url).pathname,
        harness: new URL("../client/multichart-harness.html", import.meta.url).pathname,
        banner: new URL("../client/banner-harness.html", import.meta.url).pathname,
      },
    },
  },
};
