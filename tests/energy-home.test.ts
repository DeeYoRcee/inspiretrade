import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, statSync } from 'node:fs';
import { buildSync } from 'esbuild';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { track, storyTime, storyScroll, sampleStory, follow, SCROLL_FACTOR, STORY_UNITS } from '../client/src/components/landing/energy-story.ts';

const require = createRequire(import.meta.url);
const result = buildSync({ entryPoints: [new URL('../client/src/components/landing/EnergyHome.tsx', import.meta.url).pathname], bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', external: ['react', 'react/jsx-runtime', '@/lib/giveaway', '@/hooks/use-auth'], loader: { '.css': 'empty' } });
const mod = { exports: {} as { default?: React.ComponentType<any> } };
new Function('require', 'module', 'exports', result.outputFiles[0].text)((id: string) => id === '@/hooks/use-auth' ? { useAuth: () => ({ user: null, loading: false }) } : id === '@/lib/giveaway' ? { fetchGiveawayStatusAuthed: async () => null, shouldShowGiveaway: (s: any) => !!s?.ok && !s.ended && !s.closed } : require(id), mod, mod.exports);
const Home = mod.exports.default!;
const render = (props = {}) => renderToStaticMarkup(createElement(Home, { reduced: false, onLogin() {}, onSignup() {}, ...props }));

test('piecewise story mapping hits all six stops and is reversible', () => {
  const s = [0, 2.5, 3, 10.5, 11.1, 18], t = [3.2, 5.7, 7, 14.5, 15.7, 22.6];
  s.forEach((stop, i) => { assert.equal(storyTime(stop), t[i]); assert.ok(Math.abs(storyScroll(t[i]) - stop) < 1e-10); });
  for (let x = 0; x < 18; x += .03) assert.ok(Math.abs(storyScroll(storyTime(x)) - x) < 1e-10);
  assert.equal(storyTime(-50), 3.2); assert.equal(storyTime(99), 22.6);
});

test('Fritsch–Carlson tracks interpolate exact keys without interval overshoot', () => {
  const keys = [[0, 0], [1, .2], [1.1, 2], [3, 1.8], [4, 1.8], [7, -3]] as const;
  const fn = track(keys);
  for (const [x, y] of keys) assert.ok(Math.abs(fn(x) - y) < 1e-10);
  for (let i = 0; i < keys.length - 1; i++) {
    const [x0, y0] = keys[i], [x1, y1] = keys[i + 1];
    for (let j = 0; j <= 100; j++) {
      const v = fn(x0 + (x1 - x0) * j / 100);
      assert.ok(v >= Math.min(y0, y1) - 1e-10 && v <= Math.max(y0, y1) + 1e-10);
    }
  }
  assert.ok(Math.abs((fn(.00001) - fn(0)) / .00001) < .001);
  assert.ok(Math.abs((fn(7) - fn(6.99999)) / .00001) < .001);
  assert.throws(() => track([[0, 0], [0, 1]]));
});

test('smoothing is time-step invariant, reversible and bypassed for reduced motion', () => {
  assert.ok(Math.abs(follow(follow(0, 4, 16, false), 4, 16, false) - follow(0, 4, 32, false)) < 1e-10);
  assert.ok(follow(4, 0, 16, false) < 4);
  assert.equal(follow(0, 4, 0, true), 4);
});

test('intro completes without scroll and all story tracks remain finite both directions', () => {
  assert.equal(sampleStory(3.2, 0).intro, 0);
  assert.equal(sampleStory(3.2, 3).intro, 1);
  assert.equal(sampleStory(3.2, 0, true).intro, 1);
  assert.equal(sampleStory(22.6, 4).dashboard, 1);
  assert.equal(sampleStory(3.2, 4).dashboard, 0);
  for (let t = 3.2; t < 22.6; t += .05) {
    const a = sampleStory(t, 5), b = sampleStory(t, 5);
    assert.deepEqual(a, b);
    assert.ok(Object.values(a).every(Number.isFinite));
  }
});

test('requested branding, exact trading copy and supplied dashboard image are rendered', () => {
  const html = render();
  assert.equal((html.match(/data-moment=/g) || []).length, 4);
  assert.match(html, /Everything about trading/); assert.match(html, /all in one place/);
  assert.match(html, /Your complete trading ecosystem\. Trade global markets, unlock funded opportunities, track your progress and turn your trading potential into performance\./);
  assert.match(html, /src="\/images\/landing\/inspiretrade-wordmark.png"/);
  assert.match(html, /alt="InspireTrade"/);
  assert.match(html, /Loading giveaway/);
  assert.match(html, />Giveaway<\/button>/);
  assert.match(html, /class="energy-nav-login"[^>]*>Login<\/button>/);
  assert.ok(html.indexOf('class="energy-nav-login"') < html.indexOf('class="energy-nav-cta"'));
  assert.doesNotMatch(html, /Next-Generation|Energy Networks|Ambrel Grid|19,270|Request Payment/);
  for (const asset of ['inspiretrade-wordmark.png']) {
    assert.ok(statSync(new URL(`../client/public/images/landing/${asset}`, import.meta.url)).size > 1000);
  }
  assert.match(html, /aria-label="Energy platform navigation"/);
  assert.equal((html.match(/<img /g) || []).length, 2);
  assert.doesNotMatch(html, /<video|<iframe|<audio/);
  assert.doesNotMatch(html, /href="\/pricing"|Request demo|GRID INTELLIGENCE|The Future of Clean Power|We unify generation/);
  assert.match(html, />Dashboard<\/button>/);
  assert.match(html, />Explore site<\/button>/);
  assert.match(html, /TRADING ECOSYSTEM/);
  assert.match(html, />About<\/button>/);
  assert.match(html, />Ecosystem<\/button>/);
  assert.match(html, /class="energy-primary"[^>]*>Get started<\/button>/);
  assert.doesNotMatch(html, /energy-plus|>Product<|>Features /);
  assert.match(html, /Everything you need to/);
  assert.match(html, /trade, grow and get funded\./);
  assert.match(html, /We bring trading tools, funded opportunities, performance tracking and trader rewards together in one powerful ecosystem — giving you everything you need to focus on what matters: becoming a better trader\./);
  assert.match(html, /Trade smarter\. Grow stronger\./);
  assert.match(html, /Go further\./);
  assert.match(html, /One connected ecosystem that removes barriers between market access, funded trading and continuous improvement\./);
});

test('auth overlay makes the entire background inert, and all three Geist files are local', () => {
  assert.match(render({ overlayOpen: true }), /class="energy-stage" inert="" aria-hidden="true"/);
  assert.match(render({ reduced: true }), /energy-reduced/);
  const css = readFileSync(new URL('../client/src/components/landing/energy-home.css', import.meta.url), 'utf8');
  for (const weight of ['Regular', 'Medium', 'SemiBold']) {
    assert.ok(statSync(new URL(`../client/public/fonts/energy/Geist-${weight}.woff2`, import.meta.url)).size > 1000);
    assert.ok(css.includes(`/fonts/energy/Geist-${weight}.woff2`));
  }
});


test('story scroll distance is doubled and all chapter links share that scale', () => {
  assert.equal(SCROLL_FACTOR, .22 * 2);
  assert.equal(STORY_UNITS * SCROLL_FACTOR, 7.92);
  assert.equal(storyScroll(22.6) * SCROLL_FACTOR * 800, 6336);
});

test('concept footer is removed, four CTAs are magnetic, first heading line is semibold', () => {
  const html = render();
  assert.doesNotMatch(html, /AMBREL GRID|CONCEPT EXPERIENCE/);
  assert.equal((html.match(/class="energy-magnetic"/g) || []).length, 4);
  const css = readFileSync(new URL('../client/src/components/landing/energy-home.css', import.meta.url), 'utf8');
  assert.match(css, /\.energy-hero h1>\.energy-scramble:first-child\{font-weight:600\}/);
  assert.match(css, /#energy-track\{height:892vh/);
});


test('giveaway navigation precedes Dashboard and inline entry reuses the real server-backed component', () => {
  const html = render();
  assert.ok(html.indexOf('>Giveaway</button>') < html.indexOf('>Dashboard</button>'));
  const source = readFileSync(new URL('../client/src/components/landing/LandingGiveaway.tsx', import.meta.url), 'utf8');
  assert.match(source, /fetchGiveawayStatusAuthed/);
  assert.match(source, /<GiveawayModal status=\{status\} onClose=\{stayOpen\} embedded onLogin=\{onLogin\}/);
  const css = readFileSync(new URL('../client/src/components/landing/energy-home.css', import.meta.url), 'utf8');
  assert.match(css, /nth-child\(2\)\{font-style:italic\}/);
});


test('header links are centered and Ecosystem has no decorative plus; active giveaway banner uses server truth', () => {
 const html = render();
 assert.match(html, />Ecosystem<\/button>/);
 assert.match(html, /energy-giveaway-banner-host/);
 const css = readFileSync(new URL('../client/src/components/landing/energy-home.css', import.meta.url), 'utf8');
 assert.match(css, /left:50%;transform:translateX\(-50%\);height:100%/);
 const banner = readFileSync(new URL('../client/src/components/landing/GiveawayBanner.tsx', import.meta.url), 'utf8');
 assert.match(banner, /shouldShowGiveaway\(status\)/);
 assert.match(banner, /status\.deadlineMs <= now/);
 assert.match(banner, /status\.poolUsd\.toLocaleString\(\)/);
});


test('realistic supplied banner keeps green hover glow and live giveaway text', () => {
 const banner = readFileSync(new URL('../client/src/components/landing/GiveawayBanner.tsx', import.meta.url), 'utf8');
 assert.match(banner, /giveaway-realistic\.webp/);
 assert.doesNotMatch(banner, /<svg/);
 assert.match(banner, /status\.poolUsd\.toLocaleString\(\)/);
 assert.ok(statSync(new URL('../client/public/images/landing/giveaway-realistic.webp', import.meta.url)).size > 1000);
 const css = readFileSync(new URL('../client/src/components/landing/energy-home.css', import.meta.url), 'utf8');
 assert.match(css, /\.energy-giveaway-banner:hover\{filter:drop-shadow\(0 8px 25px #25de8555\)\}/);
});

test('restored homepage is wired into current auth and newer pointer-lock fixes survive', () => {
 const auth = readFileSync(new URL('../client/src/pages/AuthPage.tsx', import.meta.url), 'utf8');
 assert.match(auth, /import EnergyHome from/);
 assert.doesNotMatch(auth, /<V0Home/);
 assert.match(auth, /<EnergyHome\s+reduced=\{reduced\}\s+overlayOpen/);
 const modal = readFileSync(new URL('../client/src/components/giveaway/GiveawayModal.tsx', import.meta.url), 'utf8');
 assert.match(modal, /energy-giveaway-content pointer-events-auto/);
 assert.match(modal, /className="pointer-events-auto relative/);
});


test('first visit shows regular artwork immediately without a loading box or unconfirmed prize', () => {
 const html = render();
 assert.match(html, /View the Christmas giveaway/);
 assert.match(html, /giveaway-realistic.webp/);
 assert.match(html, /View giveaway/);
 assert.doesNotMatch(html, /Checking event details|energy-giveaway-pending/);
 assert.doesNotMatch(html, /725,000/);
 const source = readFileSync(new URL('../client/src/components/landing/GiveawayBanner.tsx', import.meta.url), 'utf8');
 assert.match(source, /useState<GiveawayStatus \| null>\(readBannerStatus\)/);
 assert.match(source, /const CACHE_MS = 60_000/);
 assert.match(source, /fetchPriority="high"/);
});
