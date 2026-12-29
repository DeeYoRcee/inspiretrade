import { useAuth } from "@/hooks/use-auth";
import { useCallback, useEffect, useState } from 'react';
import { GiveawayModal } from '@/components/giveaway/GiveawayModal';
import { fetchGiveawayStatusAuthed, type GiveawayStatus } from '@/lib/giveaway';

/** Real server-backed giveaway, not a screenshot or duplicate entry flow. */
export default function LandingGiveaway({ onLogin }: { onLogin: () => void }) {
  const { user, loading: authLoading } = useAuth();
  const [status, setStatus] = useState<GiveawayStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const stayOpen = useCallback(() => {}, []);
  useEffect(() => {
    let active = true;
    setLoading(true);
    const refresh = () => { void fetchGiveawayStatusAuthed().then(result => {
      if (!active) return;
      setStatus(result?.ok ? result : null);
      setLoading(false);
    }); };
    refresh();
    window.addEventListener("it-giveaway:changed", refresh);
    return () => { active = false; window.removeEventListener("it-giveaway:changed", refresh); };
  }, [attempt, user?.uid, authLoading]);
  if (loading) return <p className="energy-giveaway-message" role="status">Loading giveaway…</p>;
  if (!status) return <div className="energy-giveaway-message" role="status"><p>Giveaway details are temporarily unavailable.</p><button type="button" onClick={() => setAttempt(attempt + 1)}>Try again</button></div>;
  return <GiveawayModal status={status} onClose={stayOpen} embedded onLogin={onLogin} />;
}
