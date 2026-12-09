#!/usr/bin/env bash
# P135 — deploy ONLY the Firebase Realtime Database rules (nothing else).
# Run this from a machine with firebase CLI auth (firebase login), e.g. your
# own laptop — the sandbox has no Firebase credentials.
set -euo pipefail
cd "$(dirname "$0")/.."

echo "== Pre-flight =="
node -e "const r=require('./database.rules.json'); const root=r.rules||r; \
const d=root.depositRequests, dr=root.depositReceipts, dri=root.depositReceiptsIndex; \
if(!d||!d['\$uid']||d['\$uid']['.read']!=='\$uid === auth.uid'||d['\$uid']['.write']!==false) { console.error('depositRequests rules WRONG'); process.exit(1);} \
if(!dr||dr['.read']!==false||dr['.write']!==false){console.error('depositReceipts deny WRONG');process.exit(1);} \
if(!dri||dri['.read']!==false||dri['.write']!==false){console.error('depositReceiptsIndex deny WRONG');process.exit(1);} \
console.log('rules file verified: depositRequests read-own/write-never, receipts fully denied');"

echo "== Deploying ONLY database rules (project: $(node -p "require('./.firebaserc').projects.default")) =="
npx firebase-tools deploy --only database --non-interactive

echo "== Post-check =="
npx firebase-tools database:rules:get --non-interactive | node -e "let s=''; process.stdin.on('data',d=>s+=d).on('end',()=>{ \
const fs=require('fs'); \
let a=s.trim(); let b=fs.readFileSync('database.rules.json','utf8').trim(); \
try{ const p=JSON.parse(a); if(p&&p.rules) a=JSON.stringify(p.rules); }catch{} \
try{ const p=JSON.parse(b); if(p&&p.rules) b=JSON.stringify(p.rules); }catch{} \
console.log(a===b?'VERIFIED: deployed rules == local database.rules.json':'WARNING: deployed rules differ from local file — inspect manually'); \
});"
