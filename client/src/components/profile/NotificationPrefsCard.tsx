import { useEffect, useState } from "react";
import { BellRing, Volume2, VolumeX } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import {
  hydrateNotifPrefs, persistNotifPrefs,
  NOTIF_PREFS_DEFAULTS, type NotificationPrefs,
} from "@/lib/notification-prefs";

/**
 * PHASE 155 — notification preferences (Profile settings card). Persisted to
 * RTDB users/{uid}/prefs/notificationPrefs + a localStorage mirror. The
 * critical guard is contractual and stated in the copy: critical wallet and
 * challenge records ALWAYS render in the in-app history — no toggle can hide
 * them. The legacy news/calendar/alert feeds keep their own existing controls.
 */

const ROWS: { key: keyof NotificationPrefs; label: string; hint: string }[] = [
  { key: "trading", label: "Trading", hint: "Trade activity digest, daily-loss and drawdown warnings" },
  { key: "challenges", label: "Challenges", hint: "Purchases, passed/failed, funded activation" },
  { key: "wallet", label: "Wallet & payouts", hint: "Deposits, withdrawals, payout decisions" },
  { key: "rewards", label: "Rewards & levels", hint: "XP, level-ups, tasks, case drops" },
  { key: "community", label: "Community", hint: "Leaderboard position changes" },
];

export function NotificationPrefsCard() {
  const [prefs, setPrefs] = useState<NotificationPrefs>(NOTIF_PREFS_DEFAULTS);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let alive = true;
    void hydrateNotifPrefs().then((p) => { if (alive) { setPrefs(p); setLoaded(true); } });
    return () => { alive = false; };
  }, []);

  const toggle = (key: keyof NotificationPrefs) => {
    const next = { ...prefs, [key]: !prefs[key] };
    setPrefs(next);
    void persistNotifPrefs(next);
  };

  return (
    <div className="rounded-xl border border-border/50 bg-card/40 p-4 sm:p-5">
      <div className="mb-3 flex items-center gap-2">
        <BellRing className="h-4 w-4 text-primary" />
        <h3 className="text-sm font-semibold">Notifications</h3>
        <span className="ml-auto text-[10px] text-muted-foreground">
          {loaded ? "" : "loading…"}
        </span>
      </div>
      <div className="space-y-3">
        {ROWS.map((r) => (
          <div key={r.key} className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <Label className="text-xs font-medium">{r.label}</Label>
              <p className="text-[11px] leading-snug text-muted-foreground">{r.hint}</p>
            </div>
            <Switch
              checked={prefs[r.key]}
              aria-label={`${r.label} notifications`}
              onCheckedChange={() => toggle(r.key)}
            />
          </div>
        ))}
        <div className="flex items-start justify-between gap-4 border-t border-border/40 pt-3">
          <div className="min-w-0">
            <Label className="inline-flex items-center gap-1.5 text-xs font-medium">
              {prefs.sound ? <Volume2 className="h-3.5 w-3.5 text-primary" /> : <VolumeX className="h-3.5 w-3.5 text-muted-foreground" />}
              Sound effects
            </Label>
            <p className="text-[11px] leading-snug text-muted-foreground">A short chime when something new arrives</p>
          </div>
          <Switch checked={prefs.sound} aria-label="Notification sound" onCheckedChange={() => toggle("sound")} />
        </div>
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <Label className="text-xs font-medium">In-app popups</Label>
            <p className="text-[11px] leading-snug text-muted-foreground">Brief toast when a new notification arrives</p>
          </div>
          <Switch checked={prefs.inAppToast} aria-label="In-app notification popups" onCheckedChange={() => toggle("inAppToast")} />
        </div>
      </div>
      <p className="mt-3 border-t border-border/40 pt-3 text-[11px] leading-snug text-muted-foreground">
        Critical financial events (deposits, paid payouts, max-drawdown warnings) always stay in your in-app
        notification history — no setting can hide them.
      </p>
    </div>
  );
}
