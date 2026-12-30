import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';
import { readFileSync } from 'node:fs';

function harness() {
  const auth: { currentUser: { uid: string } | null } = { currentUser: null };
  const storage = new Map<string, string>();
  const calls: string[] = [];
  let response: any = { ok: true, entered: true };
  const result = buildSync({ entryPoints: [new URL('../client/src/lib/giveaway.ts', import.meta.url).pathname], bundle: true, write: false, platform: 'node', format: 'cjs', external: ['@/lib/api', '@/lib/firebase'] });
  const mod = { exports: {} as any };
  const req = (id: string) => id === '@/lib/firebase' ? { auth } : { authedFetch: async (path: string) => { calls.push(`${auth.currentUser?.uid ?? 'guest'}:${path}`); if (!auth.currentUser) throw Error('not authenticated'); return response; } };
  new Function('require','module','exports','localStorage','fetch',result.outputFiles[0].text)(req,mod,mod.exports, { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string,v: string) => storage.set(k,v), removeItem: (k: string) => storage.delete(k) }, async () => ({ ok: true, json: async () => ({ ok: true, entered: null }) }));
  return { api: mod.exports, auth, storage, calls, setResponse: (value: any) => { response = value; } };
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
 assert.match(popup,/if \(!status\) return <div/);
 assert.match(popup,/You’ve already joined the giveaway/);
 assert.match(popup,/disabled=\{!statusReady \|\| entering\}/);
});
