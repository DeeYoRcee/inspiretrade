/**
 * P148 — GET /api/payout-stats (public; served by the wallet function via
 * the vercel.json rewrite — Vercel Hobby is capped at 12 functions and the
 * deployment is at 12/12, so no new function could be added).
 *
 * Returns ONLY the aggregate payout totals for the public LIVE PAYOUT
 * COUNTER (Community Stats + Login page). No auth, no per-user rows, no
 * ids/emails/wallet data — see payout-stats-core.publicView. The response
 * is cached in memory (30s) and marked s-maxage=30 + stale-while-revalidate,
 * so visitor traffic never re-reads Firebase per request; the first-ever
 * read derives the initial totals from the authoritative paid records once
 * and persists them in publicStats/payouts.
 */
import { rtdb } from "../lib/firebase";
import { publicView, seedStatsFromWithdrawals, applySeedToStats } from "../lib/payout-stats-core";
const STATS_TTL_MS = 30000;
let statsCache = null;
export async function payoutStatsAction(req, res) {
    const now = Date.now();
    if (statsCache && now - statsCache.at < STATS_TTL_MS) {
        res.setHeader("Cache-Control", "public, max-age=15, s-maxage=30, stale-while-revalidate=60");
        return res.status(200).json(statsCache.payload);
    }
    const db = rtdb();
    const statsRef = db.ref("publicStats/payouts");
    let node = (await statsRef.get()).val();
    if (!node) {
        // P148 — one-time seed: historical completed payouts become the initial
        // totals (honest zeros when none exist); concurrent seeds converge on
        // the transaction (the loser sees the committed node and skips).
        const all = (await db.ref("withdrawals").once("value")).val() || {};
        const seed = seedStatsFromWithdrawals(all);
        const seeded = await statsRef.transaction((cur) => applySeedToStats(cur, seed));
        node = (seeded.committed ? seeded.snapshot.val() : (await statsRef.get()).val()) || seed;
    }
    const payload = publicView(node);
    statsCache = { at: now, payload };
    res.setHeader("Cache-Control", "public, max-age=15, s-maxage=30, stale-while-revalidate=60");
    return res.status(200).json(payload);
}
