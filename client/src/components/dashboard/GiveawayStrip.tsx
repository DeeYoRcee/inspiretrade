import { useEffect, useState } from "react";
import { useAuth } from "@/hooks/use-auth";
import { fetchGiveawayStatusAuthed, readCachedGiveawayStatus, type GiveawayStatus } from "@/lib/giveaway";

/* P313 (owner) — slim MOBILE-ONLY giveaway strip for the dashboard top.
 * Sits ABOVE the SessionTracker/TraderLevel row, full width (same edges as
 * the two cards), replaces the big in-tracker gift box on phones:
 *   · ~56px tall, radius 14
 *   · small 40px gift icon on the left, gently wiggling (CSS transform,
 *     paused under prefers-reduced-motion)
 *   · "GIVEAWAY" bold + the REAL prize/days-left (or "✓ Joined") under it
 *   · a "›" on the right; the whole strip opens the giveaway popup
 *     (the same `it-giveaway:open` event every other entry point uses)
 * The strip disappears entirely once the giveaway has ended/closed.
 * Data comes from the SAME shared 30s-cached authed status loader the gift
 * box and the popup use — no extra network traffic, no duplicated polling.
 * P318 (owner) — COLOR: the hardcoded brick gradient is replaced by the
 * SITE'S OWN red — the strip now derives from the theme's `--destructive`
 * variable (the exact red every badge/alert on the platform uses), so it
 * automatically matches the active theme (vader's bright red, the default
 * crimson, …) instead of a fixed off-palette shade. A black overlay
 * gradient darkens it toward the right edge (bulletproof fallback: if the
 * gradient is unsupported the flat red base still renders). */

/** Compact 40px gift-box icon (mini of the tracker box: red body, gold
 *  ribbon, bow) — pure SVG, wiggles via the gw-strip-gift class. */
function MiniGiftArt() {
  return (
    <svg viewBox="0 0 48 48" className="block h-10 w-10 shrink-0" aria-hidden focusable="false">
      <defs>
        <linearGradient id="gws-body" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ef4444" />
          <stop offset="1" stopColor="#991b1b" />
        </linearGradient>
        <linearGradient id="gws-ribbon" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fde68a" />
          <stop offset="1" stopColor="#d97706" />
        </linearGradient>
      </defs>
      {/* bow */}
      <ellipse cx="17" cy="9" rx="6" ry="4.2" fill="none" stroke="#fbbf24" strokeWidth="2.4" />
      <ellipse cx="31" cy="9" rx="6" ry="4.2" fill="none" stroke="#f59e0b" strokeWidth="2.4" />
      <rect x="21" y="8" width="6" height="6" rx="2" fill="#fde68a" stroke="#b45309" strokeWidth="1.2" />
      {/* lid */}
      <rect x="6" y="14" width="36" height="8" rx="2" fill="#dc2626" />
      <rect x="6" y="14" width="36" height="2.6" rx="1.3" fill="#fb8a8a" opacity="0.85" />
      {/* body */}
      <rect x="8" y="22" width="32" height="22" rx="2.5" fill="url(#gws-body)" />
      {/* ribbon */}
      <rect x="21" y="14" width="6" height="30" fill="url(#gws-ribbon)" />
      {/* gloss */}
      <rect x="10" y="23.5" width="9" height="19" rx="2" fill="#ffffff" opacity="0.10" />
    </svg>
  );
}

export function GiveawayStrip() {
  const { user } = useAuth();
  const [status, setStatus] = useState<GiveawayStatus | null>(readCachedGiveawayStatus);

  useEffect(() => {
    let on = true;
    setStatus(readCachedGiveawayStatus());
    const refresh = () => {
      void fetchGiveawayStatusAuthed().then((s) => {
        if (!on) return;
        if (s) setStatus(s);
      });
    };
    refresh();
    /* the lib caches for 30s — the same cadence the gift box and the modal
       host already run at; the `it-giveaway:changed` event updates instantly
       after a join from any surface */
    const timer = window.setInterval(refresh, 60_000);
    window.addEventListener("it-giveaway:changed", refresh);
    return () => {
      on = false;
      clearInterval(timer);
      window.removeEventListener("it-giveaway:changed", refresh);
    };
  }, [user?.uid]);

  const s = status;
  // P313 — once the giveaway has ended/closed the strip is removed entirely
  if (s && (s.ended || s.closed)) return null;

  const joined = s?.entered === true;
  const daysLeft = s && Number.isFinite(s.deadlineMs) && s.deadlineMs > 0
    ? Math.floor((s.deadlineMs - Date.now()) / 86_400_000)
    : null;
  const prize = `$${Math.round((s?.poolUsd ?? 0) / 1000)}K`;
  /* the SAME real-data line the gift box face renders (P295 floor rule) */
  const sub = joined
    ? "✓ Joined"
    : daysLeft != null && daysLeft > 0
      ? `${prize} · ${daysLeft} day${daysLeft === 1 ? "" : "s"} left`
      : s ? prize : "Open the giveaway";

  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new CustomEvent("it-giveaway:open"))}
      aria-label="Open the Christmas Giveaway"
      className="flex h-14 w-full items-center gap-3 overflow-hidden rounded-[14px] px-3 text-left shadow-[0_10px_30px_-14px_rgba(0,0,0,0.85)] transition-transform duration-150 active:scale-[0.985]"
      style={{
        /* the theme's own red (same var the site's badges/alerts use),
           darkening toward the right via a plain black overlay gradient */
        backgroundColor: "hsl(var(--destructive))",
        backgroundImage: "linear-gradient(90deg, rgba(0,0,0,0) 0%, rgba(0,0,0,0.28) 55%, rgba(0,0,0,0.5) 100%)",
      }}
    >
      {/* P318 (owner) — the wiggle moved to the wrapper span so the 3D
          holiday topper (santa hat + snow-dusted fir, baubles, star, bow,
          fairy lights — alpha-keyed PNG asset) sways TOGETHER with the gift.
          The topper sits on the box lid covering the engraved bow. */}
      <span className="gw-strip-gift relative block h-10 w-10 shrink-0">
        <MiniGiftArt />
        <img
          src="/gift-decor-topper-small.png"
          alt=""
          aria-hidden
          draggable={false}
          className="pointer-events-none absolute -top-[7px] left-1/2 w-[30px] -translate-x-1/2 -rotate-[6deg] drop-shadow-[0_2px_5px_rgba(0,0,0,0.5)]"
        />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] font-black uppercase leading-tight tracking-[0.14em] text-white">GIVEAWAY</span>
        <span className="block truncate text-[11px] font-semibold leading-tight text-amber-200">{sub}</span>
      </span>
      {/* chevron */}
      <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0 text-white/85" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="m9 18 6-6-6-6" />
      </svg>
    </button>
  );
}
