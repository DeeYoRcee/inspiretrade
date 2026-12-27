import { useEffect, useState } from "react";
import { Gift } from "lucide-react";
import { GiveawayModal } from "@/components/giveaway/GiveawayModal";
import {
  fetchGiveawayStatusAuthed,
  markGiveawaySeen,
  shouldShowGiveaway,
  type GiveawayStatus,
} from "@/lib/giveaway";

/* P258 — the giveaway appears immediately after successful registration or
   login (the dashboard mounts → the gate runs BEFORE any Daily Reward
   interaction) and only once per user; a persistent entry point (the pill
   beside the Overview title) reopens it any time. */
export function GiveawayGate({ showPill = true }: { showPill?: boolean }) {
  const [status, setStatus] = useState<GiveawayStatus | null>(null);
  const [open, setOpen] = useState(false);

  /* P268 (owner) — the popup fires on EVERY signed-in entry (even for users
     who already participated). If the Daily Reward dialog is on screen at
     that moment, the Giveaway modal waits and opens right after it closes —
     both flows work, neither is lost, they never stack. */
  const openWhenFree = () => {
    const dailyRewardUp = () => !!document.querySelector(".fixed.inset-0.z-\\[95\\]");
    if (!dailyRewardUp()) { setOpen(true); return; }
    let tries = 0;
    const iv = window.setInterval(() => {
      tries++;
      if (!dailyRewardUp() || tries > 40) { window.clearInterval(iv); setOpen(true); }
    }, 250);
  };

  useEffect(() => {
    let on = true;
    const run = () => fetchGiveawayStatusAuthed().then((s) => {
      if (!on) return;
      setStatus(s);
      if (shouldShowGiveaway(s)) openWhenFree();
    });
    void run();
    // P268 — a cold auth token can 401 the first status fetch; retry once
    const t = window.setTimeout(() => {
      if (on) void run();
    }, 1500);
    const onOpenReq = () => setOpen(true);
    window.addEventListener("it-giveaway:open", onOpenReq);
    return () => { on = false; window.clearTimeout(t); window.removeEventListener("it-giveaway:open", onOpenReq); };
  }, []);

  return (
    <>
      {showPill && status && !status.ended && !status.closed && !status.entered && (
        <button
          onClick={() => setOpen(true)}
          className="tr-badge inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold text-emerald-200 transition-colors hover:text-emerald-100"
        >
          <Gift className="h-3.5 w-3.5" />
          Christmas Giveaway
        </button>
      )}
      {open && status && (
        <GiveawayModal
          status={status}
          onClose={() => { setOpen(false); markGiveawaySeen(); }}
        />
      )}
    </>
  );
}
