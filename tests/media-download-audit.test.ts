import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
const require = createRequire(import.meta.url);
function load(entry: string, mocks: Record<string, unknown>) {
  const output = buildSync({ entryPoints: [new URL(`../${entry}`, import.meta.url).pathname], bundle: true, write: false, platform: 'node', format: 'cjs', external: Object.keys(mocks) });
  const module = { exports: {} as any };
  new Function('require', 'module', 'exports', output.outputFiles[0].text)((id: string) => id in mocks ? mocks[id] : require(id), module, module.exports);
  return module.exports;
}
function response() {
  return { code: 0, headers: {} as Record<string,string>, body: undefined as any,
    status(n: number) { this.code=n; return this; },
    setHeader(k: string,v: string) { this.headers[k]=v; },
    json(value: any) { this.body=value; return this; },
    send(value: any) { this.body=value; return this; }, end() {return this;},
  };
}
function fixture(read: (id: string) => Promise<string | null>) {
  return load('api/_src/admin/media.ts', {'../lib/firebase': {
    rtdb:()=>({ref:(path: string)=>({once:async()=>{const value=await read(path.split('/').at(-1)!);return {val:()=>value};}})}),
    HttpError: class extends Error {status: number; code: string; constructor(status:number,code:string,message:string){super(message);this.status=status;this.code=code;}},
  }});
}
const request=(id='a'.repeat(32), headers={})=>({url:`/api/admin?action=media-get&id=${id}`,headers});
const bytes=Buffer.from('the exact original media bytes');
const data=`data:image/webp;base64,${bytes.toString('base64')}`;

test('concurrent and repeated public media reads use one RTDB download, preserving original bytes and URL',async()=>{
  let reads=0;
  const {mediaGet}=fixture(async()=>{reads++;await new Promise(r=>setTimeout(r,5));return data;});
  const responses=Array.from({length:12},response);
  await Promise.all(responses.map(res=>mediaGet(request(),res)));
  await mediaGet(request(),response());
  assert.equal(reads,1);
  for(const res of responses){assert.equal(res.code,200);assert.deepEqual(res.body,bytes);assert.equal(res.headers['Content-Type'],'image/webp');assert.equal(res.headers['Cache-Control'],'public, max-age=31536000, immutable');}
});

test('conditional media request returns 304 without bytes or another database read',async()=>{
  let reads=0;const {mediaGet}=fixture(async()=>{reads++;return data;});
  const first=response();await mediaGet(request(),first);
  assert.equal(first.headers.ETag,`"${createHash('sha256').update(bytes).digest('hex')}"`);
  for(const value of [first.headers.ETag,`"unrelated", W/${first.headers.ETag}`,'*']){
    const res=response();await mediaGet(request('a'.repeat(32),{'if-none-match':value}),res);
    assert.equal(res.code,304);assert.equal(res.body,undefined);assert.equal(res.headers['Content-Length'],undefined);
  }
  assert.equal(reads,1);
});

test('invalid/missing media and failed reads never become a cached success and can recover',async()=>{
  let reads=0;let mode='missing';
  const {mediaGet}=fixture(async()=>{reads++;if(mode==='error')throw Error('database offline');return mode==='missing'?null:mode==='corrupt'?'invalid stored data':data;});
  const bad=response();await mediaGet(request('../bad'),bad);assert.equal(bad.code,400);assert.equal(reads,0);
  const absent=response();await mediaGet(request(),absent);assert.equal(absent.code,404);
  mode='corrupt';const corrupt=response();await mediaGet(request(),corrupt);assert.equal(corrupt.code,500);assert.equal(corrupt.body.error,'CORRUPT');
  mode='error';await assert.rejects(()=>mediaGet(request(),response()),/database offline/);
  mode='ok';const restored=response();await mediaGet(request(),restored);assert.equal(restored.code,200);assert.equal(reads,4);
});

test('public media cache expires after five minutes and enforces its 24 MiB byte budget',async()=>{
  const original=Date.now;let now=0;Date.now=()=>now;
  try {
    const counts=new Map<string,number>();const large=`data:video/mp4;base64,${Buffer.alloc(6*1024*1024,7).toString('base64')}`;
    const {mediaGet}=fixture(async(id)=>{counts.set(id,(counts.get(id)||0)+1);return large;});
    const ids=['a','b','c','d','e'].map(x=>x.repeat(32));
    for(const id of ids)await mediaGet(request(id),response());
    await mediaGet(request(ids[1]),response());assert.equal(counts.get(ids[1]),1,'recent cache item retained');
    await mediaGet(request(ids[0]),response());assert.equal(counts.get(ids[0]),2,'oldest evicted');
    now=300001;await mediaGet(request(ids[0]),response());assert.equal(counts.get(ids[0]),3,'expired data fetched again');
  } finally {Date.now=original;}
});

test('chat and handle resolution read only consumed profile children, not media galleries',async()=>{
  const calls:string[]=[];const profile={avatar:'data:image/jpeg;base64,abcd',avatarVideo:'media:abcdef1234',username:'Trader',usernames:{alias:{username:'alias'}}};
  const {readAuthorMedia,readProfileHandles}=load('client/src/lib/profile-media-reads.ts',{
    '@/lib/firebase':{db:{}},'firebase/database':{ref:(_:any,path:string)=>path,get:async(path:string)=>{calls.push(path);return {val:()=>profile[path.split('/').at(-1)! as keyof typeof profile]};}},
  });
  assert.deepEqual(await readAuthorMedia('uid'),{avatar:profile.avatar,avatarVideo:profile.avatarVideo,username:'Trader'});
  assert.deepEqual(await readProfileHandles('uid'),{username:'Trader',usernames:profile.usernames});
  assert.deepEqual(calls,['avatar','avatarVideo','username','username','usernames'].map(x=>`users/uid/profile/${x}`));
  assert.ok(calls.every(x=>!x.endsWith('/profile')&&!x.endsWith('/media')));
});

test('narrow profile reads preserve missing-field nulls and surface permission/network errors',async()=>{
  let fail=false;
  const {readAuthorMedia}=load('client/src/lib/profile-media-reads.ts',{
    '@/lib/firebase':{db:{}},'firebase/database':{ref:(_:any,path:string)=>path,get:async()=>{if(fail)throw Error('permission denied');return {val:()=>null};}},
  });
  assert.deepEqual(await readAuthorMedia('uid'),{avatar:null,avatarVideo:null,username:null});
  fail=true;await assert.rejects(()=>readAuthorMedia('uid'),/permission denied/);
});
