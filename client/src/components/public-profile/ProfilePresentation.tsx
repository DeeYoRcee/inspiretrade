import { useEffect, useRef, useState } from "react";
import { Instagram, Send, Twitter, Crown, Activity, Target, TrendingUp, TrendingDown, CalendarDays, Zap } from "lucide-react";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/lib/language-context";
import { type PublicProfileSnapshot } from "@/lib/public-profile";
import { getProfileBackground, BackgroundVideo } from "@/lib/profile-backgrounds";
import { titlesForProfile, TitleStrip } from "@/pages/TitlesPage";
import { ProfileFrame } from "@/components/profile/ProfileFrame";
import { MediaLightbox } from "@/components/media-lightbox";
import {
  MAX_PROFILE_VIDEO_SECONDS, sortedMediaList, resolveProfileMediaSrc, bindTrimLoop, type ProfileMediaItem,
} from "@/lib/profile-media";
import { levelStyleFor, totalXpForLevel, xpForNextLevel } from "@shared/xp";

/**
 * PHASE 62 (user request): the PUBLIC profile must mirror the REAL profile
 * screen — same Telegram-style hero, the same 4-cell stat grid (trades, win
 * rate, net P/L, member since) and the same BIO info card. The old profit
 * factor / drawdown / win-rate cards and the trade history list are gone.
 */
/** Mirrors the own-profile StatCell (ProfilePage) — same classes, same ring. */
function StatCell({ label, value, tone, icon: Icon, iconTone, ring, ringTone }: {
  label: string;
  value: string;
  tone?: string;
  icon?: typeof Crown;
  iconTone?: string;
  ring?: number;
  ringTone?: string;
}) {
  return (
    <div className="relative overflow-hidden rounded-2xl border border-border/50 bg-gradient-to-b from-primary/[0.06] to-transparent px-2 py-3 text-center transition-colors hover:border-primary/40">
      {Icon && (
        <div className="mx-auto mb-1 flex h-7 w-7 items-center justify-center rounded-lg border border-border/50 bg-card/70">
          <Icon className={cn("h-3.5 w-3.5", iconTone)} />
        </div>
      )}
      <p className={cn("font-number text-base font-bold leading-tight", tone)}>{value}</p>
      <p className="mt-0.5 truncate text-[9px] font-medium text-muted-foreground">{label}</p>
      {ring != null && (
        <div className="mx-auto mt-1.5 h-1 w-4/5 overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full transition-[width] duration-700"
            style={{ width: `${Math.round(Math.min(1, Math.max(0, ring)) * 100)}%`, background: ringTone || "hsl(var(--primary))" }}
          />
        </div>
      )}
    </div>
  );
}

export function ProfilePresentation({ profile }: { profile: PublicProfileSnapshot }) {
  const { t } = useLanguage();
  // P91 — older / fallback snapshots can miss displayName; reading .split on
  // it crashed the whole public profile ("broken page" right after clicking a
  // nickname). Fall back to the handle before building the initials.
  const initials =
    (profile.displayName || profile.username || "?")
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "IT";

  const stats = profile.statistics;
  const recent = [...(profile.history || [])].slice(0, 5);
  const background = getProfileBackground(profile.background);
  // looping avatar video: the uploaded one wins, legacy CEO catalog video as fallback.
  // P78 — `media:{hash}` ids resolve to the public media endpoint (they were
  // previously passed through raw, which broke the public hero video).
  const videoSrc = profile.avatarVideo ? resolveProfileMediaSrc(profile.avatarVideo) : (() => {
    const v = profile.profileVideo;
    if (!v) return null;
    if (/^https?:\/\//i.test(v)) return v;
    return getProfileBackground(v)?.src || null;
  })();
  // P78 — Telegram-style media strip + trim playback (mirrors ProfilePage)
  const mediaItems = sortedMediaList(profile.media);
  const heroMedia = mediaItems.find((m) => m.kind === "video" && m.src === profile.avatarVideo) || null;
  // P75 — Telegram-style segment playback: the video plays the POSTED SEGMENT,
  // never the raw full-length file. Priority: media-item trim → the snapshot's
  // avatarVideoTrim (derived at publish time) → the 60s platform cap.
  const heroTrimStart = heroMedia?.trimStart ?? profile.avatarVideoTrim?.trimStart ?? 0;
  const heroTrimEndRaw = heroMedia?.trimEnd ?? profile.avatarVideoTrim?.trimEnd;
  const heroTrimEnd = heroTrimEndRaw != null && heroTrimEndRaw > 0
    ? Math.min(heroTrimEndRaw, MAX_PROFILE_VIDEO_SECONDS)
    : MAX_PROFILE_VIDEO_SECONDS;
  const heroVideoRef = useRef<HTMLVideoElement | null>(null);
  const [stripView, setStripView] = useState<number | null>(null);
  useEffect(() => {
    return bindTrimLoop(heroVideoRef.current, heroTrimStart, heroTrimEnd);
  }, [heroTrimStart, heroTrimEnd, videoSrc]);
  // P76 — trader level badge math (snapshot carries the publish-time level);
  // level 0 is a valid state now (0–99 XP) — no 1-floor clamp
  const lvl = profile.traderLevel ?? 0;
  const lvlStyle = levelStyleFor(lvl);
  const lvlNeed = xpForNextLevel(lvl) || 1;
  const lvlInto = Math.max(0, (profile.traderXp ?? 0) - totalXpForLevel(lvl));

  return (
    // P77 user request — the equipped frame wraps the WHOLE hero card in the
    // card's rounded shape (same as the own-profile page), the avatar stays
    // frameless
    <ProfileFrame frame={profile.frame} variant="card">
    <article
      className={cn(
        "overflow-hidden rounded-3xl border bg-card shadow-[0_24px_90px_rgba(0,0,0,.28)]",
        // Phase 30: CEO = red stroke, VIP (premium) = gold stroke on the public page
        profile.ceo
          ? "border-red-500/70 shadow-[0_0_36px_rgba(239,68,68,0.16)]"
          : profile.vip
            ? "border-amber-400/80 shadow-[0_0_36px_rgba(251,191,36,0.15)]"
            : "border-border/60",
      )}
    >
      {/* Telegram-like mini profile card — Steam-style animated background */}
      <header
        className="relative isolate overflow-hidden bg-gradient-to-b from-emerald-950 via-[#071712] to-slate-950 px-5 pb-7 pt-9 text-center text-white sm:px-8"
        style={background ? { background: background.tint } : undefined}
      >
        {background && (
          <>
            {/* P66 — shared renderer: handles video AND image picks (+ the
                animated fx overlay that comes with image picks) */}
            <BackgroundVideo background={background} opacity={0.55} className="absolute inset-0 -z-10 h-full w-full object-cover" />
            <div className="absolute inset-0 -z-10 bg-gradient-to-t from-slate-950/85 via-slate-950/35 to-slate-950/45" />
          </>
        )}
        <div className="pointer-events-none absolute -right-24 -top-32 h-80 w-80 rounded-full bg-emerald-400/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-40 left-[20%] h-72 w-96 rounded-full bg-cyan-300/[0.06] blur-3xl" />

        {/* P77 — the rectangular frame wraps the hero CARD below.
            P184 (owner) — the avatar wears the equipped RING (the circular
            slot), independent from the card frame. */}
        <div className="relative mx-auto w-fit">
          <ProfileFrame frame={profile.ring} variant="ring">
          <div
            className={cn(
              // P187 R4 — an equipped ring REPLACES the circular border
              "relative flex h-24 w-24 items-center justify-center overflow-hidden rounded-full bg-emerald-100/10 text-2xl font-black text-emerald-50 shadow-[0_8px_40px_-8px_rgba(16,185,129,0.5)]",
              profile.ring ? "" : profile.ceo ? "border-red-500 border-2" : profile.vip ? "border-amber-400 border-2" : "border-emerald-200/30 border-2",
            )}
          >
            {videoSrc ? (
              <video
                ref={heroVideoRef}
                src={videoSrc}
                autoPlay
                loop
                muted
                playsInline
                preload="metadata"
                className="h-full w-full object-cover"
              />
            ) : profile.avatar ? (
              <img src={profile.avatar} alt={profile.displayName} className="h-full w-full object-cover" referrerPolicy="no-referrer" />
            ) : (
              initials
            )}
          </div>
          </ProfileFrame>
        </div>

        {/* P78 — Telegram-style media strip (public visitors see the same
            gallery; videos play only their trim window) */}
        {mediaItems.length > 0 && (
          <div className="relative mx-auto mt-4 flex max-w-full gap-2 overflow-x-auto pb-1 snap-x [scrollbar-width:thin]">
            {mediaItems.map((m: ProfileMediaItem & { id: string }, i: number) => (
              <div
                key={m.id}
                role="button"
                tabIndex={0}
                onClick={() => setStripView(i)}
                onKeyDown={(e) => e.key === "Enter" && setStripView(i)}
                className="h-14 w-14 shrink-0 cursor-zoom-in snap-start overflow-hidden rounded-xl border border-emerald-200/20 bg-emerald-100/5 transition hover:border-emerald-200/60"
              >
                {m.kind === "video" ? (
                  <video src={resolveProfileMediaSrc(m.src) || undefined} muted playsInline preload="metadata" className="h-full w-full object-cover" />
                ) : (
                  <img src={m.src} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" referrerPolicy="no-referrer" />
                )}
              </div>
            ))}
          </div>
        )}

        {/* Phase 32b: Telegram-style badge inline to the right of the name */}
        <div className="relative mt-3 flex items-center justify-center gap-1.5">
          <h2 className="text-2xl font-bold tracking-tight">{profile.displayName}</h2>
          {profile.ceo && (
            <span className="inline-flex items-center gap-0.5 rounded-full border border-red-400/60 bg-red-500/20 px-1.5 py-px text-[10px] font-bold uppercase tracking-wider text-red-300" title="CEO">
              <Crown className="h-2.5 w-2.5" />CEO
            </span>
          )}
          {!profile.ceo && profile.vip && (
            <span className="inline-flex items-center gap-0.5 rounded-full border border-amber-400/60 bg-amber-400/20 px-1.5 py-px text-[10px] font-bold uppercase tracking-wider text-amber-300" title="VIP">
              <Crown className="h-2.5 w-2.5" />VIP
            </span>
          )}
          {/* P74 — trader level badge, colored by the progression band.
              PHASE 104 — legend/ultimate tiers wear the iridescent badge */}
          {(profile.traderLevel ?? 0) > 0 && (
            <span
              className={`inline-flex items-center gap-0.5 rounded-full border px-1.5 py-px text-[10px] font-bold uppercase tracking-wider ${lvlStyle.animated ? "it-rank-badge-shimmer" : ""}`}
              style={lvlStyle.gradient
                ? { borderColor: `${lvlStyle.color}66`, background: lvlStyle.gradient, color: lvlStyle.text }
                : { borderColor: `${lvlStyle.color}66`, color: lvlStyle.color, background: `${lvlStyle.color}1f` }}
              title={t("traderLevel")}
            >
              <Zap className="h-2.5 w-2.5" />Lv {profile.traderLevel}
            </span>
          )}
          {/* P118 owner request — the milestone "LVL n" pill is REMOVED: the
              "Lv n" chip above already shows the level and the two numbers
              (milestone band vs level) read as a contradiction */}
        </div>
        {/* P74 — mini XP progress under the public name */}
        {(profile.traderLevel ?? 0) > 0 && (
          <div className="relative mx-auto mt-2 w-full max-w-[220px]">
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full transition-[width] duration-700" style={{ width: `${Math.min(100, (lvlInto / lvlNeed) * 100)}%`, background: lvlStyle.color }} />
            </div>
            <p className="font-number mt-1 text-center text-[10px] text-emerald-50/50">{(profile.traderXp ?? 0).toLocaleString()} XP · {lvlStyle.name}</p>
          </div>
        )}
        <p className="relative text-sm text-emerald-50/60">@{profile.username}</p>
        {/* P206 (owner) — a public profile shows the PUBLISHED snapshot, not
            live stats (privacy design). Label the exact publish moment so
            visitors always know WHICH point in time the results are from. */}
        <p className="relative mt-0.5 text-[11px] font-medium text-emerald-50/45">
          Snapshot · {new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(Number(profile.updatedAt) || Date.now()))}
        </p>
        {/* P67 user request: earned titles (CEO / VIP / Collector) render on
            every public profile — computed from the published snapshot. */}
        <TitleStrip size="sm" titles={titlesForProfile({ ceo: profile.ceo, isPremium: profile.vip, usernames: profile.usernames, level: profile.traderLevel, titleHidden: profile.titleHidden })} />

        {/* P74 user request: the held-username chips moved out of the poster —
            they render in the info card above the bio, like the own-profile */}

        {/* social handles — Instagram / Telegram / X */}
        {(profile.social?.instagram || profile.social?.telegram || profile.social?.x) && (
          <div className="relative mt-2.5 flex items-center justify-center gap-2">
            {profile.social?.instagram && (
              <a
                href={`https://instagram.com/${profile.social.instagram}`}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Instagram"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-white/5 text-white/80 transition-colors hover:bg-white/15 hover:text-white"
              >
                <Instagram className="h-4 w-4" />
              </a>
            )}
            {profile.social?.telegram && (
              <a
                href={`https://t.me/${profile.social.telegram}`}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Telegram"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-white/5 text-white/80 transition-colors hover:bg-white/15 hover:text-white"
              >
                <Send className="h-4 w-4" />
              </a>
            )}
            {profile.social?.x && (
              <a
                href={`https://x.com/${profile.social.x}`}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="X"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-white/5 text-white/80 transition-colors hover:bg-white/15 hover:text-white"
              >
                <Twitter className="h-4 w-4" />
              </a>
            )}
          </div>
        )}

        {/* P63R user request: the in-poster stat pills are gone — they
            duplicated the 4-cell stat grid below the poster. The grid is the
            single source of stats now. */}

        {/* bio = strategy, one short block */}
        {profile.strategy && (
          <p className="relative mx-auto mt-4 max-w-xl whitespace-pre-wrap text-[13px] leading-5 text-white/70">
            {profile.strategy}
          </p>
        )}
      </header>

      {/* the SAME layout as the own-profile screen: 4 stat cells + BIO card */}
      <div className="space-y-4 p-4 sm:p-6">
        {stats && (
          <section className="grid grid-cols-4 gap-2">
            <StatCell label={t("totalTrades")} value={String(stats.totalTrades)} icon={Activity} iconTone="text-sky-400" />
            <StatCell
              label={t("winRate")}
              value={profile.winRate && profile.winRate.total > 0 && Number.isFinite(profile.winRate.rate) ? `${profile.winRate.rate.toFixed(0)}%` : "—"}
              icon={Target}
              iconTone="text-emerald-400"
              ring={profile.winRate && profile.winRate.total > 0 ? profile.winRate.wins / profile.winRate.total : 0}
              ringTone="hsl(var(--success))"
            />
            <StatCell
              label={t("netPnl")}
              value={`${stats.netPnl >= 0 ? "+$" : "-$"}${Math.abs(Math.round(stats.netPnl)).toLocaleString("en-US")}`}
              tone={stats.netPnl >= 0 ? "text-emerald-400" : "text-red-400"}
              icon={stats.netPnl >= 0 ? TrendingUp : TrendingDown}
              iconTone={stats.netPnl >= 0 ? "text-emerald-400" : "text-red-400"}
            />
            <StatCell
              label={t("profileMemberSince")}
              value={profile.createdAt ? new Date(profile.createdAt).toLocaleDateString(undefined, { month: "short", year: "numeric" }) : "—"}
              icon={CalendarDays}
              iconTone="text-violet-400"
            />
          </section>
        )}

        {/* Telegram-style BIO card — identical to the own-profile info card */}
        <section className="divide-y divide-border/50 rounded-3xl border border-border/50 bg-card/60">
          {/* P63R user request: rows sit on one shared, slightly tighter left
              edge so the label and its content read as one block, and the
              held-username chips got stronger plates so they no longer look
              like words merged into a sentence. */}
          {(profile.usernames?.length ?? 0) > 0 && (
            <div className="px-3.5 py-3">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{t("profileUsernameRow")}</span>
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                {profile.usernames!.slice(0, 10).map((u) => (
                  <span
                    key={u.key}
                    className={
                      u.key === profile.usernameKey
                        ? "inline-flex max-w-[130px] items-center truncate rounded-full border border-[#3390ec]/50 bg-[#3390ec]/20 px-2.5 py-1 text-[11px] font-semibold text-[#3390ec]"
                        : "inline-flex max-w-[130px] items-center truncate rounded-full border border-white/20 bg-white/[0.08] px-2.5 py-1 text-[11px] font-semibold text-white/80"
                    }
                  >
                    @{u.username}
                  </span>
                ))}
              </div>
            </div>
          )}
          <div className="px-3.5 py-3">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{t("profileBio")}</span>
            <p className={profile.strategy ? "mt-1.5 whitespace-pre-wrap text-[13px] leading-6" : "mt-1.5 text-[13px] text-muted-foreground"}>
              {profile.strategy || t("profileBioEmpty")}
            </p>
          </div>
        </section>
      </div>
    </article>
    {/* P78 — gallery pager (trim-aware videos) */}
    <MediaLightbox
      src={stripView != null ? resolveProfileMediaSrc(mediaItems[stripView]?.src) : null}
      kind={stripView != null ? mediaItems[stripView]?.kind : "image"}
      caption={profile.displayName}
      trimStart={stripView != null ? mediaItems[stripView]?.trimStart : undefined}
      trimEnd={stripView != null ? mediaItems[stripView]?.trimEnd : undefined}
      onPrev={stripView != null && stripView > 0 ? () => setStripView((i) => (i ?? 1) - 1) : undefined}
      onNext={stripView != null && stripView < mediaItems.length - 1 ? () => setStripView((i) => (i ?? -1) + 1) : undefined}
      onClose={() => setStripView(null)}
    />
    </ProfileFrame>
  );
}
