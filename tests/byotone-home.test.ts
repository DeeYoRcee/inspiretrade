import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { buildSync } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

// Exercise the rendered component without a browser or Firebase account.
// CSS is checked by the Vite build; effects and interactions by preview checks.
const require = createRequire(import.meta.url);
const result = buildSync({
  entryPoints: [new URL("../client/src/components/landing/ByotoneHome.tsx", import.meta.url).pathname],
  bundle: true,
  write: false,
  platform: "node",
  format: "cjs",
  jsx: "automatic",
  external: ["react", "react/jsx-runtime"],
  loader: { ".css": "empty" },
});
const componentModule = { exports: {} as { default?: React.ComponentType<any> } };
new Function("require", "module", "exports", result.outputFiles[0].text)(require, componentModule, componentModule.exports);
const Home = componentModule.exports.default!;
const render = (extra = {}) => renderToStaticMarkup(createElement(Home, {
  reduced: false, onLogin() {}, onSignup() {}, ...extra,
}));

test("first visit gates the journey with two explicit sound choices", () => {
  const html = render();
  assert.match(html, /role="dialog" aria-modal="true"/);
  assert.match(html, /Enter with sound/);
  assert.match(html, /Continue in silence/);
  assert.match(html, /inert="" aria-hidden="true"/);
  assert.match(html, /aria-pressed="false"/);
});

test("authentication overlay skips the entry gate and makes the background inert", () => {
  const html = render({ overlayOpen: true });
  assert.doesNotMatch(html, /role="dialog"/);
  assert.match(html, /inert="" aria-hidden="true"/);
});

test("all eight unique chapter targets and native FAQ controls are rendered", () => {
  const html = render({ overlayOpen: true });
  assert.equal((html.match(/data-chapter="[0-7]"/g) || []).length, 8);
  assert.equal((html.match(/<details>/g) || []).length, 6);
  for (const id of ["introduction", "experience", "expect", "harmonic", "voices", "spaces", "questions", "signal"]) {
    assert.equal((html.match(new RegExp(`id="${id}"`, "g")) || []).length, 1);
  }
  assert.match(html, /aria-label="Previous testimonial"/);
  assert.match(html, /aria-label="Next testimonial"/);
});

test("reduced motion is exposed to the stylesheet and no external audio is embedded", () => {
  const html = render({ reduced: true });
  assert.match(html, /class="byo-home byo-reduced"/);
  assert.doesNotMatch(html, /<audio|<iframe|autoplay/);
  assert.match(html, /href="\/privacy-policy"/);
  assert.match(html, /Not affiliated/);
});
