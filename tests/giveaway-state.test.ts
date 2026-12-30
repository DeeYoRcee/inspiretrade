import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';
import { readFileSync } from 'node:fs';

function harness() {
  const auth: { currentUser: { uid: string } | null } = { currentUser: null };
  const storage = new Map<string, string>();
  const calls: string[] = [];
  let response: any = { ok: true, entered: true };
  /** P310 — per-path artificial latency (ms): simulates a slow status request
   *  racing a fast entry, the exact production race condition. */
  const delays: { match: string; ms: number }[] = [];
  const result = buildSync({ entryPoints: [new URL('../client/src/lib/giveaway.ts', import.meta.url).pathname], bundle: true, write: false, platform: 'node', format: 'cjs', external: ['@/lib/api', '@/lib/firebase'] });
  const mod = { exports: {} as any };
  const req = (id: string) => id === '@/lib/firebase' ? { auth } : { authedFetch: async (path: string) => { calls.push(`${auth.currentUser?.uid ?? 'guest'}:${path}`); if (!auth.currentUser) throw Error('not authenticated'); const d = delays.find(x => path.includes(x.match))?.ms ?? 0; if (d > 0) await new Promise(r => setTimeout(r, d)); return response; } };
  new Function('require','module','exports','localStorage','fetch',result.outputFiles[0].text)(req,mod,mod.exports, { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string,v: string) => storage.set(k,v), removeItem: (k: string) => storage.delete(k) }, async () => ({ ok: true, json: async () => ({ ok: true, entered: null }) }));
  return { api: mod.exports, auth, storage, calls, setResponse: (value: any) => { response = value; }, setDelay: (match: string, ms: number) => { delays.push({ match, ms }); } };
}

test('guest result is not reused after login and account A status cannot leak to account B', async () => {
 const h=harness();
 assert.equal((await h.api.fetchGiveawayStatusAuthed()).entered,null);
 h.auth.currentUser={uid:'A'};
 assert.equal((await h.api.fetchGiveawayStatusAuthed()).entered,true);
 assert.equal(h.api.readCachedGiveawayStatus().entered,true);
 h.auth.currentUser={uid:'B'};
 assert.equal(h.api.readCachedGiveawayStatus(),null);
 h.setResponse({ok:true,entered:false});
 assert.equal((await h.api.fetchGiveawayStatusAuthed()).entered,false);
 assert.equal(h.calls.length,3);
 h.auth.currentUser=null;
 assert.equal(h.api.readCachedGiveawayStatus(),null);
});

test('same-account concurrent status calls deduplicate and a successful entry invalidates old status', async () => {
 const h=harness(); h.auth.currentUser={uid:'A'};
 h.setResponse({ok:true,entered:false});
 await Promise.all([h.api.fetchGiveawayStatusAuthed(),h.api.fetchGiveawayStatusAuthed()]);
 assert.equal(h.calls.length,1);
 h.setResponse({ok:true,entered:true});
 await h.api.enterGiveaway();
 assert.equal((await h.api.fetchGiveawayStatusAuthed()).entered,true);
 assert.equal(h.calls.length,3);
});

test('server never reuses a negative entry cache and writes positive cache after transaction completion', () => {
 const source=readFileSync(new URL('../api/_src/admin/giveaway.ts',import.meta.url),'utf8');
 assert.match(source,/hit\?\.entered === true && Date\.now\(\) - hit\.at < ENTRY_TTL_MS/);
 assert.match(source,/entryCache\.set\(user\.uid, \{ at: Date\.now\(\), entered: true, username: uname \}\);\s+return json\(res, 200/);
});

test('session gift box never returns null for missing/closed event and refreshes status', () => {
 const tracker=readFileSync(new URL('../client/src/components/dashboard/SessionTracker.tsx',import.meta.url),'utf8');
 const box=tracker.slice(tracker.indexOf('function GiveawayGiftBox'),tracker.indexOf('export function SessionTracker'));
 assert.doesNotMatch(box,/return null/);
 assert.match(tracker,/const boxVisible = true/);
 assert.match(tracker,/it-giveaway:changed/);
 assert.match(box,/View giveaway/);
});

test('visit popup opens independently of status availability and joined state keeps its confirmation', () => {
 const popup=readFileSync(new URL('../client/src/components/giveaway/GiveawayPopup.tsx',import.meta.url),'utf8');
 const auto=popup.slice(popup.indexOf('const tryOpen ='),popup.indexOf('/* second ticker'));
 assert.doesNotMatch(auto,/!statusReady|!status|!giveawayActive/);
 assert.match(popup,/if \(!status\) return/);
 assert.match(popup,/✓ You are participating/);
 assert.match(popup,/disabled=\{!statusReady \|\| entering\}/);
});

test('P310 the popup is a 4-state machine — loading never shows Join, errors show English Retry, no Uzbek checking strings', () => {
 const popup=readFileSync(new URL('../client/src/components/giveaway/GiveawayPopup.tsx',import.meta.url),'utf8');
 // state machine phases
 assert.match(popup,/"loading" \| "ready" \| "error"/);
 // Join renders ONLY when the server said entered === false for this uid
 assert.match(popup,/canJoin = phase === "ready" && status\?\.entered === false/);
 // English error + working Retry (compact card and inline variant)
 assert.match(popup,/Couldn't load your participation status\./);
 assert.match(popup,/loadStatus\(true\)/);
 // the loading state is a spinner row — no join button inside it
 assert.match(popup,/Checking your entry…/);
 // the stuck Uzbek verification strings are GONE
 assert.doesNotMatch(popup,/Qatnashganlik|Qayta tekshirish/);
 // NO background status polling interval in the popup
 assert.doesNotMatch(popup,/setInterval\((\(\) => )?refresh, \d+_000\)/);
 assert.doesNotMatch(popup,/setInterval\(\(\) => loadStatus/);
});

test('P310 the full modal opens immediately (host mounts the shell before any fetch resolves)', () => {
 const host=readFileSync(new URL('../client/src/components/giveaway/GiveawayModalHost.tsx',import.meta.url),'utf8');
 const openReq=host.slice(host.indexOf('const openReq'),host.indexOf('window.addEventListener("it-giveaway:open", openReq)'));
 const shellAt=openReq.indexOf('setOpen(true)');
 const fetchAt=openReq.indexOf('loadStatus(');
 assert.ok(shellAt > -1 && fetchAt > shellAt, 'setOpen(true) must run BEFORE the status load in the open request');
 assert.match(host,/status=\{status\}/);
 const modal=readFileSync(new URL('../client/src/components/giveaway/GiveawayModal.tsx',import.meta.url),'utf8');
 assert.match(modal,/status: GiveawayStatus \| null/);
 // loading = skeleton + spinner inside the visible shell, never a Join button
 assert.match(modal,/Loading giveaway details…/);
 assert.match(modal,/✓ You are participating/);
 assert.doesNotMatch(modal,/You are in — good luck!/);
 assert.doesNotMatch(modal,/Qatnashganlik/);
 // error state inside the shell with Retry
 assert.match(modal,/Couldn't load your participation status\./);
 assert.match(modal,/onRetry && \(/);
});

test('P310 stale status responses can never overwrite newer participation state', async () => {
 const h=harness(); h.auth.currentUser={uid:'A'};
 h.setResponse({ok:true,entered:false});
 const first=h.api.fetchGiveawayStatusAuthed();
 // a forced retry starts a NEW generation while the first is still in flight
 const second=h.api.fetchGiveawayStatusAuthed(true);
 assert.equal(await first,null,'a superseded fetch resolves to null instead of its stale data');
 const secondResult=await second;
 assert.equal(secondResult.entered,false);
 assert.notEqual(secondResult,null);
 assert.equal(h.calls.length,2);
});

test('P310 invalidation bumps the generation so a pre-entry response cannot paint over the joined state', async () => {
 const h=harness(); h.auth.currentUser={uid:'A'};
 h.setResponse({ok:true,entered:false});
 // the status request is SLOW (cold start) while the entry completes FAST
 // on another surface — the exact production race
 h.setDelay('giveaway-status', 40);
 const inflight=h.api.fetchGiveawayStatusAuthed();
 h.setResponse({ok:true,entered:true});
 await h.api.enterGiveaway(); // resolves BEFORE the slow status fetch → invalidates + bumps generation
 assert.equal(await inflight,null,'the pre-entry response is discarded after invalidation');
 h.setDelay('giveaway-status', 0);
 const after=h.api.fetchGiveawayStatusAuthed(true);
 assert.equal((await after).entered,true);
});
