/**
 * P271 — the FULL Giveaway modal host: one always-mounted listener that opens
 * the detailed GiveawayModal on the `it-giveaway:open` event. Guests (landing
 * CTA), the authed shell and the popup's "View giveaway" link all share this
 * single instance — one modal, one status fetch (the lib caches it).
 */
import { useAuth } from "@/hooks/use-auth";
import { useEffect, useState } from "react";
import { GiveawayModal } from "@/components/giveaway/GiveawayModal";
import { fetchGiveawayStatusAuthed, type GiveawayStatus } from "@/lib/giveaway";

export function GiveawayModalHost() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<GiveawayStatus | null>(null);

  useEffect(() => { setOpen(false); setStatus(null); }, [user?.uid]);

  useEffect(() => {
    let on = true;
    const openReq = () => {
      void fetchGiveawayStatusAuthed().then((s) => {
        if (!on || !s) return;
        setStatus(s);
        setOpen(true);
      });
    };
    window.addEventListener("it-giveaway:open", openReq);
    return () => { on = false; window.removeEventListener("it-giveaway:open", openReq); };
  }, [user?.uid]);

  if (!open || !status) return null;
  return <GiveawayModal key={user?.uid ?? "guest"} status={status} onClose={() => setOpen(false)} />;
}
