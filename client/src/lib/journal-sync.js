/**
 * P99.5 — journal auto-sync core (shared by the always-on PropJournalSync
 * component and the blotter's manual "save to journal" button).
 *
 * WHY THIS EXISTS: the Phase 57 auto-sync lived inside TradingBlotter and its
 * history query only ran while the History/Stats TAB was open — trades closed
 * without that tab open never reached the journal. The sync now runs at the
 * TerminalPage level regardless of tabs, and the manual button shares the
 * SAME dedupe markers so a hand-journaled trade is never double-saved.
 *
 * Dedupe: stable server trade id (`p:{id}`) with a derived fallback
 * (`d:{sym}-{entry}-{closedAt}-{side}`), mirrored in RTDB
 * (users/{uid}/journalSync) + localStorage — cross-device safe.
 */
import { get, ref, set } from "firebase/database";
import { db } from "@/lib/firebase";
import { getInstrument } from "@shared/terminal";
export function journalKeyFor(tr) {
    return tr.id ? `p:${tr.id}` : `d:${tr.symbol}-${tr.entry}-${tr.closedAt}-${tr.side}`;
}
export function journalPayload(tr, account) {
    return {
        assetName: getInstrument(tr.symbol)?.name ?? tr.symbol,
        entryPrice: tr.entry,
        exitPrice: tr.exit,
        lotSize: tr.lots,
        profit: tr.pnl,
        type: tr.side === "buy" ? "BUY" : "SELL",
        category: getInstrument(tr.symbol)?.assetClass === "crypto" ? "CRYPTO" : "FOREX",
        timestamp: tr.closedAt,
        exitTime: tr.closedAt,
        instrumentSymbol: tr.symbol,
        instrumentName: getInstrument(tr.symbol)?.name ?? tr.symbol,
        emotion: "neutral",
        comment: `Terminal ${account?.label ?? "DEMO"} (${tr.reason})`,
        // Phase 57: provenance — official prop trade, auto-synced + verified
        source: "prop",
        serverTradeId: tr.id,
        ...(account?.id ? { propAccountId: account.id } : {}),
        propAccountLabel: account?.label ?? "DEMO",
    };
}
export async function writeJournalEntry(uid, tr, account) {
    const { push } = await import("firebase/database");
    await push(ref(db, `trades/${uid}`), journalPayload(tr, account));
}
/** Load the merged dedupe markers (localStorage ∪ RTDB mirror). */
export async function loadJournalMarkers(uid) {
    const merged = new Set();
    try {
        for (const k of JSON.parse(localStorage.getItem(`it_journal_auto_${uid}`) || "[]"))
            merged.add(k);
    }
    catch { /* fresh */ }
    try {
        // cross-device dedupe: the RTDB mirror is the source of truth
        const snap = await get(ref(db, `users/${uid}/journalSync`));
        const val = snap.val();
        if (val && typeof val === "object")
            for (const k of Object.keys(val))
                merged.add(k);
    }
    catch { /* rules/offline — LS marker still guards */ }
    return merged;
}
/** Persist markers locally + cross-device (bounded: 500 newest by timestamp). */
export async function saveJournalMarkers(uid, keys) {
    try {
        localStorage.setItem(`it_journal_auto_${uid}`, JSON.stringify([...keys].slice(-500)));
    }
    catch { /* quota — best effort */ }
    try {
        const marker = {};
        const now = Date.now();
        [...keys].slice(-500).forEach((k, i) => { marker[k] = now - (500 - i); });
        await set(ref(db, `users/${uid}/journalSync`), marker);
    }
    catch { /* offline — retried on the next history load */ }
}
