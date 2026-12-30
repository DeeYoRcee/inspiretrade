import { useAuth } from "@/hooks/use-auth";
import { useEffect, useState } from 'react';
import { fetchGiveawayStatusAuthed, shouldShowGiveaway, type GiveawayStatus } from '@/lib/giveaway';

const BANNER_CACHE = 'it-public-giveaway-banner-v1';
const CACHE_MS = 60_000;
export function readBannerStatus(): GiveawayStatus | null {
  try {
    const cached = JSON.parse(sessionStorage.getItem(BANNER_CACHE) || 'null');
    if (!cached || Date.now() - cached.at > CACHE_MS || cached.at > Date.now() || !cached.status?.ok) return null;
    return { ...cached.status, entered: null };
  } catch { return null; }
}

/** User-supplied screenshot crop; event claims remain live server text. */
export default function GiveawayBanner({ onOpen }: { onOpen: () => void }) {
  const { user, loading: authLoading } = useAuth();
  const [status, setStatus] = useState<GiveawayStatus | null>(readBannerStatus);
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    let active = true;
    const artwork = new Image();
    artwork.src = '/images/landing/giveaway-realistic.webp';
    const refresh = () => { void fetchGiveawayStatusAuthed().then(s => {
      if (!active) return;
      if (s?.ok) {
        setStatus(s);
        try { sessionStorage.setItem(BANNER_CACHE, JSON.stringify({ at: Date.now(), status: { ok: s.ok, ended: s.ended, closed: s.closed, deadlineMs: s.deadlineMs, poolUsd: s.poolUsd } })); } catch { /* optional cache */ }
      } else {
        setStatus(readBannerStatus());
      }
      setLoading(false);
    }); };
    refresh();
    window.addEventListener("it-giveaway:changed", refresh);
    /* P310 — the 30s ticker only advances the local clock for the ended-check
       (the banner carries no live countdown); the STATUS refetch happens once
       on mount/identity change + after a join event, not on a loop, so the
       public homepage no longer doubles the giveaway-status request volume
       every 30 seconds per visitor. */
    const interval = window.setInterval(() => { setNow(Date.now()); }, 30_000);
    return () => { active = false; clearInterval(interval); window.removeEventListener("it-giveaway:changed", refresh); };
  }, [user?.uid, authLoading]);
  if (!status && !loading) return null;
  if (status && (!shouldShowGiveaway(status) || status.deadlineMs <= now)) return null;
  return <button type="button" className="energy-giveaway-banner" onClick={onOpen} aria-label="View the Christmas giveaway">
    <img className="energy-giveaway-art" src="/images/landing/giveaway-realistic.webp" width="882" height="517" alt="" aria-hidden="true" decoding="async" loading="eager" fetchPriority="high" />
    <span className="energy-giveaway-sign"><span className="energy-giveaway-kicker">Christmas</span><strong>GIVEAWAY</strong><span className="energy-giveaway-prize">{status ? `$${status.poolUsd.toLocaleString()} in prop accounts` : "Explore the giveaway"}</span><span className="energy-giveaway-banner-cta">{status?.entered ? 'View your entry' : status?.entered === false ? 'Join the giveaway' : 'View giveaway'} <span aria-hidden="true">↗</span></span></span>
  </button>;
}
