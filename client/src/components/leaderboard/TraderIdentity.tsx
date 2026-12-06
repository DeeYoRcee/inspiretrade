/**
 * Shared leaderboard trader identity — a compact circular avatar next to the
 * @username, and BOTH are one click target that opens the trader's PUBLIC
 * profile (`/@handle` — the same route chat and profile pages navigate to).
 *
 * Leaderboard rows only carry a claimed handle (the server strips uids), so
 * the avatar reuses the exact source the public-profile page itself uses:
 * `usePublicProfile(handle)` → looping avatar video (or the legacy CEO
 * profile video) → profile picture → initials fallback. The query is
 * deduped/cached by react-query, and the video renders muted with
 * `preload="metadata"` so a wall of rows stays light.
 *
 * Rows without a handle ("Trader", anonymous) render the same placeholder
 * the codebase used before — there is no identifier to link to.
 */
import type { ReactNode } from "react";
import { useLocation } from "wouter";
import { usePublicProfile } from "@/hooks/use-public-profile";
import { resolveProfileMediaSrc } from "@/lib/profile-media";
import { getProfileBackground } from "@/lib/profile-backgrounds";
import { MilestoneBadge } from "@/components/profile/MilestoneBadge";
import { cn } from "@/lib/utils";

/** Legacy CEO profile video: a raw URL, or an animated-background catalog id. */
function legacyProfileVideoSrc(v?: string | null): string | null {
  if (!v) return null;
  if (/^https?:\/\//i.test(v)) return v;
  return getProfileBackground(v)?.src || null;
}

/** Small deterministic color per handle for the initials fallback (same idea
    as the chat avatar's uidColor — stable hue per trader). */
function handleColor(handle: string): string {
  const hues = [190, 258, 26, 152, 340, 212, 84, 300];
  let h = 0;
  for (const c of handle) h = (h * 31 + c.charCodeAt(0)) % 997;
  return `hsl(${hues[h % hues.length]}, 62%, 52%)`;
}

export function TraderIdentity({
  username,
  fallback,
  trailing,
  className,
}: {
  /** raw claimed handle, WITHOUT the leading "@" — null/empty = no profile */
  username: string | null;
  /** placeholder label when no handle is known (e.g. "Trader") */
  fallback: string;
  /** extra inline node after the name (dashboard crown badge) */
  trailing?: ReactNode;
  className?: string;
}) {
  const [, navigate] = useLocation();
  const { data: pub } = usePublicProfile(username ?? "");
  const videoSrc = pub?.avatarVideo
    ? resolveProfileMediaSrc(pub.avatarVideo)
    : legacyProfileVideoSrc(pub?.profileVideo);
  const photoSrc = resolveProfileMediaSrc(pub?.avatar);
  // P91 — the reported "click the nickname → broken page": some callers hand
  // the row name through RAW (the dashboard passes entry.name directly), so a
  // value that already carries the leading "@" produced "/@@handle" → the
  // public-profile route bounced to its NotFound. Normalize the handle once
  // and URL-encode it — the route is /@<handle>.
  const handle = (username ?? "").replace(/^@+/, "");

  if (!handle) {
    // no handle → anonymous placeholder, nothing to link to (uid stays private)
    return (
      <div className={cn("flex min-w-0 items-center gap-2", className)}>
        <span className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full bg-secondary text-[10px] font-bold text-muted-foreground">
          ?
        </span>
        <span className="truncate text-sm italic text-muted-foreground">{fallback}</span>
      </div>
    );
  }

  const initials = handle.slice(0, 2).toUpperCase();
  return (
    <button
      type="button"
      onClick={() => navigate(`/@${encodeURIComponent(handle)}`)}
      title={`@${handle}`}
      className={cn("group flex min-w-0 items-center gap-2 text-left", className)}
    >
      <span
        className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full text-[10px] font-bold text-white"
        style={{ backgroundColor: handleColor(handle) }}
      >
        {videoSrc ? (
          <video src={videoSrc} autoPlay loop muted playsInline preload="metadata" className="h-full w-full object-cover" />
        ) : photoSrc ? (
          <img src={photoSrc} alt="" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
        ) : (
          initials
        )}
      </span>
      <span className="truncate text-sm font-semibold group-hover:underline">@{handle}</span>
      {/* P112 — the trader's earned milestone badge (Rookie 10 … Pro 50), in
          the milestone's level-band color, from the server-published profile
          snapshot; renders nothing below the first milestone */}
      {Number((pub as { traderLevel?: number } | undefined)?.traderLevel) >= 10 ? (
        <MilestoneBadge level={(pub as { traderLevel?: number }).traderLevel} size="sm" />
      ) : null}
      {trailing}
    </button>
  );
}

/** "@handle" (prop leaderboard rows) → raw handle; anything else → null. */
export function handleFromName(name: string | null | undefined): string | null {
  if (!name || !name.startsWith("@")) return null;
  return name.slice(1) || null;
}
