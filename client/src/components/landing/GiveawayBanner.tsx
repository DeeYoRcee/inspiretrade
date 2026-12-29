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
    const interval = window.setInterval(() => { setNow(Date.now()); refresh(); }, 30_000);
    return () => { active = false; clearInterval(interval); };
  }, []);
  if (!status && loading) return <button type="button" className="energy-giveaway-banner energy-giveaway-pending" onClick={onOpen} aria-label="Check giveaway details"><span className="energy-giveaway-pending-title">GIVEAWAY</span><span role="status">Checking event details…</span></button>;
  if (!shouldShowGiveaway(status) || !status || status.deadlineMs <= now) return null;
  return <button type="button" className="energy-giveaway-banner" onClick={onOpen} aria-label="View the Christmas giveaway">
    <img className="energy-giveaway-art" src="/images/landing/giveaway-realistic.webp" width="882" height="517" alt="" aria-hidden="true" decoding="async" loading="eager" fetchPriority="high" />
    <span className="energy-giveaway-sign"><span className="energy-giveaway-kicker">Christmas</span><strong>GIVEAWAY</strong><span className="energy-giveaway-prize">${status.poolUsd.toLocaleString()} in prop accounts</span><span className="energy-giveaway-banner-cta">{status.entered ? 'View your entry' : 'Join the giveaway'} <span aria-hidden="true">↗</span></span></span>
  </button>;
}
