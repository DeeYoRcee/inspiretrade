/** P205 repro bootstrap: registers the mock hooks, then runs the repro tests. */
import { register } from "node:module";
import { pathToFileURL } from "node:url";

register("./p205-mock-hooks.mjs", import.meta.url);
await import("./p205-close-repro.test.ts");
