import { initializeApp, applicationDefault } from "firebase-admin/app";
import { getDatabase } from "firebase-admin/database";

initializeApp({
  credential: applicationDefault(),
  databaseURL: "https://inspiretrade-default-rtdb.europe-west1.firebasedatabase.app",
});
const db = getDatabase();

// shallow-read the payments index: uid → (many payment ids)
const snap = await db.ref("payments").orderByKey().limitToFirst(50).get();
const uids = snap.exists() ? Object.keys(snap.val()) : [];
console.log("payment uid nodes:", uids.length);

let cardPayments = 0;
let feeFacts = [];
for (const uid of uids) {
  const ps = await db.ref(`payments/${uid}`).orderByKey().limitToLast(20).get();
  if (!ps.exists()) continue;
  for (const [id, p] of Object.entries(ps.val())) {
    const method = String(p?.method ?? p?.payment_method ?? "").toLowerCase();
    const all = JSON.stringify(p).toLowerCase();
    if (all.includes("card") || all.includes("meld")) cardPayments++;
    feeFacts.push({
      id: id.slice(0, 8), created: p?.created_at ? new Date(p.created_at).toISOString().slice(0, 16) : null,
      status: p?.status, amount: p?.amount, currency: p?.currency,
      fee_payer: p?.fee_payer ?? p?.fees?.fee_payer ?? null,
      customer_fee: p?.customer_fee ?? p?.fees?.customer_fee ?? null,
      fee_rate_bps: p?.fee_rate_bps ?? p?.fees?.fee_rate_bps ?? null,
      method_type: p?.method?.type ?? null, method_brand: p?.method?.brand ?? null,
      third_party_fee_hint: /third[- ]?party|provider fee|meld/.test(all),
      provider: p?.provider ?? null,
    });
  }
}
console.log("card/meld mentions:", cardPayments);
console.log(JSON.stringify(feeFacts.slice(-12), null, 1));
process.exit(0);
