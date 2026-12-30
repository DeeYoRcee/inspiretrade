import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
function load(entry: string, mocks: Record<string, unknown>, fetchImpl = fetch) {
  const result = buildSync({ entryPoints: [new URL(`../${entry}`, import.meta.url).pathname], bundle: true, write: false, platform: 'node', format: 'cjs', external: Object.keys(mocks) });
  const module = { exports: {} as any };
  new Function('require', 'module', 'exports', 'fetch', result.outputFiles[0].text)((id: string) => id in mocks ? mocks[id] : require(id), module, module.exports, fetchImpl);
  return module.exports;
}
function rejectUndefined(value: unknown, path = 'value') {
  if (value === undefined) throw Error(`Firebase rejects undefined at ${path}`);
  if (value && typeof value === 'object') for (const [key, child] of Object.entries(value)) rejectUndefined(child, `${path}.${key}`);
}

test('real XP grant writes a Firebase-valid notification after the economy transaction', async () => {
  const updates: { path: string; value: any }[] = [];
  let economy: any = { xp: 1, level: 1 };
  const db = { ref: (path: string) => ({
    transaction: async (fn: (value: any) => any) => { economy = fn(economy); return { committed: true, snapshot: { val: () => economy } }; },
    update: (value: any) => { rejectUndefined(value); updates.push({ path, value }); return Promise.resolve(); },
  }) };
  const { grantXpOnce } = load('api/_src/lib/xp-server.ts', {
    './firebase.ts': { logLedger: async () => {} },
    './vip.ts': { vipTierEntitlement: async () => ({ tier: null, mult: 1 }) },
    './trader-pass-xp.ts': { resolveTraderPassSeason: async () => ({ id: 'test', number: 1, name: 'Test', startsAt: 0, endsAt: 1 }), traderPassEventKey: () => 'event', notifyPendingTraderPassLevels: async () => {} },
  });
  const result = await grantXpOnce(db, 'test-user', 'trade_profit', 'trade:test', 1, 2);
  assert.equal(result.granted, true);
  assert.equal(economy.xp, 2);
  const notification = updates.find(row => row.path.includes('xp_trade_profit_'))!;
  assert.ok(notification, 'notification persisted instead of synchronous Firebase validation failure');
  assert.equal(notification.value.title, '+1 XP earned');
  assert.equal(notification.value.priority, 'normal');
});

test('daily-claim ledger payload omits inapplicable VIP fields rather than writing undefined', () => {
  const source = readFileSync(new URL('../api/_src/rewards/claim.ts', import.meta.url), 'utf8');
  const start = source.indexOf('await logLedger({\n    type: "daily_claim",');
  assert.ok(start >= 0);
  const payload = source.slice(start + 'await logLedger('.length, source.indexOf('\n  });', start) + 4);
  for (const isVip of [false, true]) {
    const row = new Function('user', 'economy', 'today', 'cycleDay', 'caseType', 'isVip', 'vipCycleDay', 'REWARD_CYCLE_DAYS', '__xpGained', `return (${payload});`)(
      { uid: 'test-user' }, { streak: 2 }, '2026-12-30', 2, 'inspire', isVip, isVip ? 2 : 0, 7, 10,
    );
    rejectUndefined(row);
    assert.equal(row.vip, isVip);
    assert.equal(row.xpGained, 10);
    assert.equal('vipCycleDay' in row, isVip);
  }
});

test('fatal cron database scan reports failure and chain cannot convert it to success', async () => {
  const monitor: any[] = [];
  const ref = { get: async () => ({ data: () => ({}) }), set: async (value: any) => { monitor.push(value); } };
  const db = {
    collection: () => ({ doc: () => ref }),
    runTransaction: async (fn: any) => fn({ get: async () => ({ data: () => ({}) }), set: () => {} }),
    collectionGroup: () => ({ orderBy: () => ({ limit: () => ({ get: async () => { throw Error('8 RESOURCE_EXHAUSTED: Quota exceeded.'); } }) }) }),
  };
  const { runTradingCron, runTradingChain } = load('api/_src/trading/cron.ts', {
    '../lib/firebase': { firestore: () => db, indexReadyError: (e: unknown) => e },
    '../lib/platform': { writeAdminAlert: async () => {} },
    './store': { evaluate: async () => { throw Error('unexpected evaluation'); } },
    './prices': { getQuotes: async () => ({}) },
    'firebase-admin/firestore': { FieldPath: { documentId: () => '__name__' } },
    '../lib/spot-recorder': { recorderStep: async () => {} },
  });
  const result = await runTradingCron();
  assert.equal(result.ok, false);
  assert.match(result.skipped, /error:/);
  assert.ok(monitor.some(row => String(row.lastError).includes('RESOURCE_EXHAUSTED')));
  const chain = await runTradingChain(50_000, 1);
  assert.equal(chain.ok, false);
  const route = readFileSync(new URL('../api/_src/trading/index.ts', import.meta.url), 'utf8');
  assert.match(route, /json\(res, result\.ok \? 200 : 503, result\)/);
});


test('quota abort remains classified for backoff rather than losing its code in a wrapper message', () => {
 const source=readFileSync(new URL('../api/_src/trading/cron.ts',import.meta.url),'utf8');
 const start=source.indexOf('if (/RESOURCE_EXHAUSTED|Quota exceeded/i.test(msg))');
 assert.ok(start>=0);
 const block=source.slice(start,source.indexOf('\n        }',start));
 assert.ok(block.indexOf('quotaFatal = true;')>=0 && block.indexOf('quotaFatal = true;')<block.indexOf('throw new Error'));
});

test('giveaway config quota failure returns retryable failure, not invented active event data', async () => {
 let configReads=0;
 const messages: string[]=[];
 const original=console.error;
 console.error=(...args: any[])=>{messages.push(args.map(String).join(' '));};
 try {
  const {giveawayStatus}=load('api/_src/admin/giveaway.ts', {
   '../lib/firebase': { firestore:()=>({collection:()=>({doc:()=>({get:async()=>{configReads++;throw Object.assign(Error('Quota exceeded.'),{code:8});}})})}), json:(res:any,status:number,body:any)=>{res.code=status;res.body=body;} },
   '../trading/store': { createAccount:async()=>{throw Error('must not create account');} },
  });
  const res:any={};
  const second:any={};
  await Promise.all([giveawayStatus({headers:{}},res),giveawayStatus({headers:{}},second)]);
  assert.equal(configReads,1,"concurrent failures share a single database read");
  assert.equal(second.code,503);
  assert.equal(res.code,503);
  assert.equal(res.body.ok,false);
  assert.equal(res.body.error,'QUOTA_EXHAUSTED');
  assert.equal('entrantCount' in res.body,false);
  assert.ok(messages.some(message=>message.includes('config read failed')),'failure remains logged');
 } finally {console.error=original;}
});


test('authenticated giveaway quota failure does not issue a redundant anonymous fallback request', async () => {
 let publicRequests=0;
 const {fetchGiveawayStatusAuthed}=load('client/src/lib/giveaway.ts', {
  '@/lib/firebase': {auth:{currentUser:{uid:'test-user'}}},
  '@/lib/api': {authedFetch:async()=>{throw Object.assign(Error('quota exhausted'),{code:'QUOTA_EXHAUSTED'});}},
 }, async()=>{publicRequests++;throw Error('must not retry quota as guest');});
 assert.equal(await fetchGiveawayStatusAuthed(),null);
 assert.equal(publicRequests,0);
});
