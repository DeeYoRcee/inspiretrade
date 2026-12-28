import { useEffect, useState } from 'react';
import { fetchGiveawayStatusAuthed, shouldShowGiveaway, type GiveawayStatus } from '@/lib/giveaway';

/** User-supplied screenshot crop; event claims remain live server text. */
export default function GiveawayBanner({ onOpen }: { onOpen: () => void }) {
  const [status, setStatus] = useState<GiveawayStatus | null>(null);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    let active = true;
    const refresh = () => { void fetchGiveawayStatusAuthed().then(s => { if (active) setStatus(s); }); };
    refresh();
    const interval = window.setInterval(() => { setNow(Date.now()); refresh(); }, 30_000);
    return () => { active = false; clearInterval(interval); };
  }, []);
  if (!shouldShowGiveaway(status) || !status || status.deadlineMs <= now) return null;
  return <button type="button" className="energy-giveaway-banner" onClick={onOpen} aria-label="View the Christmas giveaway">
    <img className="energy-giveaway-art" src="/images/landing/giveaway-realistic.webp" width="882" height="517" alt="" aria-hidden="true" decoding="async" />
    <span className="energy-giveaway-sign"><span className="energy-giveaway-kicker">Christmas</span><strong>GIVEAWAY</strong><span className="energy-giveaway-prize">${status.poolUsd.toLocaleString()} in prop accounts</span><span className="energy-giveaway-banner-cta">{status.entered ? 'View your entry' : 'Join the giveaway'} <span aria-hidden="true">↗</span></span></span>
  </button>;
}
