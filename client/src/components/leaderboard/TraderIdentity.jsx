import { useLocation } from "wouter";
import { usePublicProfile } from "@/hooks/use-public-profile";
import { resolveProfileMediaSrc } from "@/lib/profile-media";
import { getProfileBackground } from "@/lib/profile-backgrounds";
import { cn } from "@/lib/utils";
/** Legacy CEO profile video: a raw URL, or an animated-background catalog id. */
function legacyProfileVideoSrc(v) {
    if (!v)
        return null;
    if (/^https?:\/\//i.test(v))
        return v;
    return getProfileBackground(v)?.src || null;
}
/** Small deterministic color per handle for the initials fallback (same idea
    as the chat avatar's uidColor — stable hue per trader). */
function handleColor(handle) {
    const hues = [190, 258, 26, 152, 340, 212, 84, 300];
    let h = 0;
    for (const c of handle)
        h = (h * 31 + c.charCodeAt(0)) % 997;
    return `hsl(${hues[h % hues.length]}, 62%, 52%)`;
}
export function TraderIdentity({ username, fallback, trailing, className, }) {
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
        return (<div className={cn("flex min-w-0 items-center gap-2", className)}>
        <span className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full bg-secondary text-[10px] font-bold text-muted-foreground">
          ?
        </span>
        <span className="truncate text-sm italic text-muted-foreground">{fallback}</span>
      </div>);
    }
    const initials = handle.slice(0, 2).toUpperCase();
    return (<button type="button" onClick={() => navigate(`/@${encodeURIComponent(handle)}`)} title={`@${handle}`} className={cn("group flex min-w-0 items-center gap-2 text-left", className)}>
      <span className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full text-[10px] font-bold text-white" style={{ backgroundColor: handleColor(handle) }}>
        {videoSrc ? (<video src={videoSrc} autoPlay loop muted playsInline preload="metadata" className="h-full w-full object-cover"/>) : photoSrc ? (<img src={photoSrc} alt="" referrerPolicy="no-referrer" className="h-full w-full object-cover"/>) : (initials)}
      </span>
      <span className="truncate text-sm font-semibold group-hover:underline">@{handle}</span>
      {/* P118 owner request — the milestone "LVL n" pill is REMOVED (it
            duplicated the trailing Lv chip with a DIFFERENT number: milestone
            band vs level); `trailing` keeps the authoritative level chip */}
      {trailing}
    </button>);
}
/** "@handle" (prop leaderboard rows) → raw handle; anything else → null. */
export function handleFromName(name) {
    if (!name || !name.startsWith("@"))
        return null;
    return name.slice(1) || null;
}
