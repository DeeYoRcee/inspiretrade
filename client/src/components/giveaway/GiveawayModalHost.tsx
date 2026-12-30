/**
 * P271 — the FULL Giveaway modal host: one always-mounted listener that opens
 * the detailed GiveawayModal on the `it-giveaway:open` event. Guests (landing
 * CTA), the authed shell and the popup's "View giveaway" link all share this
 * single instance — one modal, one status fetch (the lib caches it).
 *
 * P310 — SLOW-MODAL FIX: the old host AWAITED the status request and only
 * then mounted the modal, so on a cold serverless start the Giveaway button
 * looked dead for seconds. The modal SHELL now mounts IMMEDIATELY and the
 * status resolves inside it (lightweight skeleton → content, or a clear
 * English error + working Retry). A status younger than the shared 30s cache
 * is reused instead of refetched, so repeated open/close cycles never fire
 * duplicate requests, and a superseded answer (generation guard in the lib)
 * can never paint a stale participation state over a newer one.
 */
import { useAuth } from "@/hooks/use-auth";
import { useCallback, useEffect, useRef, useState } from "react";
import { GiveawayModal } from "@/components/giveaway/GiveawayModal";
import { fetchGiveawayStatusAuthed, isLatestStatusFetch, type GiveawayStatus } from "@/lib/giveaway";

export type GiveawayStatusPhase = "loading" | "ready" | "error";

export function GiveawayModalHost() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<GiveawayStatus | null>(null);
  const [phase, setPhase] = useState<GiveawayStatusPhase>("loading");
  /* refs mirror the state so the event listener never needs re-registering */
  const statusRef = useRef<GiveawayStatus | null>(null);
  const phaseRef = useRef<GiveawayStatusPhase>("loading");
  const seqRef = useRef(0);

  const paint = useCallback((s: GiveawayStatus | null, ph: GiveawayStatusPhase) => {
    statusRef.current = s;
    phaseRef.current = ph;
    setStatus(s);
    setPhase(ph);
  }, []);

  const loadStatus = useCallback((force: boolean) => {
    const seq = ++seqRef.current;
    paint(statusRef.current, "loading");
    const p = fetchGiveawayStatusAuthed(force);
    void p.then((s) => {
      if (seq !== seqRef.current) return; // a newer load owns the modal state
      if (s) paint(s, "ready");
      else if (isLatestStatusFetch(p)) paint(statusRef.current, "error");
      /* else: superseded — the newer fetch owns the state */
    });
  }, [paint]);

  useEffect(() => { setOpen(false); paint(null, "loading"); seqRef.current += 1; }, [user?.uid, paint]);

  useEffect(() => {
    const openReq = () => {
      setOpen(true); // the shell appears instantly — never gated on the network
      if (statusRef.current == null) loadStatus(false);
      else if (phaseRef.current === "error") loadStatus(true); // a fresh attempt each reopen after an error
    };
    window.addEventListener("it-giveaway:open", openReq);
    return () => window.removeEventListener("it-giveaway:open", openReq);
  }, [loadStatus]);

  if (!open) return null;
  return (
    <GiveawayModal
      key={user?.uid ?? "guest"}
      status={status}
      statusPhase={phase}
      onRetry={() => loadStatus(true)}
      onClose={() => setOpen(false)}
    />
  );
}
