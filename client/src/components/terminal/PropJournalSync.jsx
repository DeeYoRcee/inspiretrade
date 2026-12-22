/**
 * P99.5 — ALWAYS-ON prop journal sync.
 *
 * Phase 57's auto-sync was trapped inside TradingBlotter: its history query
 * only ran while the History/Stats TAB was open, so prop trades closed
 * without that tab open silently never reached the journal (the exact
 * complaint this fixes). This component mounts once at the TerminalPage
 * level (desktop AND mobile shells) and syncs every closed CHALLENGE-account
 * trade to the journal regardless of which tab is visible:
 *   · refetches the closed-trade ledger every 15s + on window focus;
 *   · dedupes with the shared stable-key markers (RTDB + localStorage);
 *   · silent — the journal fill is never announced while the user trades;
 *   · manual blotter saves share the same markers → never duplicated.
 * Demo accounts stay out of the journal (P82 §3c decision, unchanged).
 */
import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { auth } from "@/lib/firebase";
import { tradingApi } from "@/lib/trading-api";
import { queryClient } from "@/lib/queryClient";
import { journalKeyFor, loadJournalMarkers, saveJournalMarkers, writeJournalEntry } from "@/lib/journal-sync";
export function PropJournalSync({ account }) {
    const markersRef = useRef(null);
    const uidRef = useRef(null);
    const q = useQuery({
        queryKey: ["journalSyncHistory", account?.id],
        enabled: !!account && account.type === "CHALLENGE",
        queryFn: () => tradingApi.getHistory(account.id, 200),
        refetchInterval: 15000,
        staleTime: 8000,
    });
    useEffect(() => {
        const onVis = () => { if (!document.hidden)
            void q.refetch(); };
        document.addEventListener("visibilitychange", onVis);
        return () => document.removeEventListener("visibilitychange", onVis);
    }, [q]);
    useEffect(() => {
        const uid = auth.currentUser?.uid || null;
        uidRef.current = uid;
        const trades = q.data;
        if (!uid || !trades?.length || !account || account.type !== "CHALLENGE")
            return;
        let cancelled = false;
        void (async () => {
            if (!markersRef.current)
                markersRef.current = await loadJournalMarkers(uid);
            if (cancelled || !markersRef.current)
                return;
            const saved = markersRef.current;
            let dirty = false;
            for (const tr of trades) {
                const key = journalKeyFor(tr);
                if (saved.has(key))
                    continue;
                saved.add(key);
                dirty = true;
                try {
                    await writeJournalEntry(uid, tr, account);
                }
                catch { /* best effort — retried next cycle */ }
            }
            if (dirty && uidRef.current) {
                await saveJournalMarkers(uid, saved);
                // P112 — the journal surfaces read the one-shot ["trades"] cache;
                // fresh auto-synced entries stayed invisible until a manual reload.
                void queryClient.invalidateQueries({ queryKey: ["trades"] });
            }
        })();
        return () => { cancelled = true; };
    }, [q.data, account?.id, account?.type]);
    return null;
}
