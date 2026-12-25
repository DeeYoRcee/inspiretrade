#!/bin/bash
# PHASE 98.3 — SPA navigation measurement harness (agent-browser + Performance API).
# Usage: measure_nav.sh <link-text> — installs a page-side observer, clicks the first
# button/a whose text contains the argument, and the page writes the result into
# window.__navResult (click→URL-change, click→post-paint, long tasks, new JS chunks).
# This script installs and clicks in one eval (sync), then the caller polls __navResult.

set -euo pipefail
TEXT_JSON=$(printf '%s' "$1" | python3 -c 'import json,sys; print(json.dumps(sys.stdin.read()))')

agent-browser eval "
(() => {
  const NAV_TEXT = $TEXT_JSON;
  window.__navResult = null;
  const t0 = performance.now();
  const seen = new Set(performance.getEntriesByType('resource').map(e => e.name));
  const longTasks = [];
  let ltObs;
  try {
    ltObs = new PerformanceObserver((list) => {
      for (const e of list.getEntries()) longTasks.push(Math.round(e.duration));
    });
    ltObs.observe({ entryTypes: ['longtask'] });
  } catch (e) { /* longtask unsupported */ }
  const startPath = location.pathname;
  const els = [...document.querySelectorAll('button, a')]
    .filter(b => (b.textContent || '').trim().toLowerCase().includes(NAV_TEXT.toLowerCase()));
  if (!els.length) { window.__navResult = { error: 'no element for: ' + NAV_TEXT }; return 'no-element'; }
  els[0].click();
  const poll = (deadline) => {
    if (location.pathname !== startPath) {
      const urlDelta = performance.now() - t0;
      requestAnimationFrame(() => requestAnimationFrame(() => {
        const paintDelta = performance.now() - t0;
        setTimeout(() => {
          const chunks = performance.getEntriesByType('resource')
            .filter(e => !seen.has(e.name) && /\\/assets\\/.*\\.js/.test(e.name))
            .map(e => ({ u: e.name.split('/').pop(), ms: Math.round(e.duration), kb: Math.round(e.transferSize / 1024) }));
          if (ltObs) ltObs.disconnect();
          window.__navResult = { from: startPath, to: location.pathname, clickToUrl: Math.round(urlDelta), clickToPaint: Math.round(paintDelta), longTasks, chunks };
        }, 250);
      }));
      return;
    }
    if (performance.now() > deadline) {
      if (ltObs) ltObs.disconnect();
      window.__navResult = { from: startPath, to: startPath, note: 'no route change within 8s', longTasks };
      return;
    }
    setTimeout(() => poll(deadline), 30);
  };
  poll(performance.now() + 8000);
  return 'started';
})()"
