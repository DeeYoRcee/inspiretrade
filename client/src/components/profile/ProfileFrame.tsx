/**
 * P75 — profile frame renderer.
 *
 * P76 user request: the frame must NOT hug the avatar photo. It renders as a
 * STANDING OUTER RING — a bigger circle outside the avatar with a visible gap
 * between the avatar and the ring (story-ring style). Built from the shared
 * catalog's CSS values (gradients only — no images, no heavy animation). The
 * gap stays transparent so the profile background shows through. Used by the
 * own-profile page, the public profile poster and the gallery previews so
 * every surface renders the same outer ring.
 */
import { getFrame } from "@shared/frames";
import { RingArt, isRingDef } from "@/components/profile/RingArt";
import { FrameArt } from "@/components/profile/FrameArt";
import { cn } from "@/lib/utils";

export function ProfileFrame({
  frame,
  className,
  children,
  /** P77 — "ring" (default): the story-style circle around the avatar.
   *  "card": the frame band wraps a WHOLE CARD (hero card) with the card's
   *  rounded-3xl shape — the user pointed at the hero card edges, the
   *  avatar stays frameless. */
  variant = "ring",
  /** P90.5 — the card band's metal nameplate; off in the gallery tiles where
   *  the tier-colored name already sits under the frame */
  plate = true,
  /** P122 — compact nameplate for the small gallery tiles (see the type) */
  compact = false,
}: {
  /** catalog frame id; null/undefined renders children unchanged */
  frame?: string | null;
  className?: string;
  children: React.ReactNode;
  variant?: "ring" | "card";
  plate?: boolean;
  /** P122 (owner) — compact nameplate for the small gallery tiles: the
   *  full-size 11px plate with 0.22em tracking overflows a ~150px tile and
   *  collides with its neighbours; compact = 8px + tighter tracking and the
   *  same centered bottom position. Wide cards keep the full plate. */
  compact?: boolean;
}) {
  const def = getFrame(frame);
  // P187 R3 — ring-variant wrappers self-center (mx-auto) so the avatar is
  // centered on the hero regardless of which branch renders
  if (!def) return <div className={cn(variant === "card" ? "w-full" : "mx-auto w-fit", className)}>{children}</div>;
  // P182 (owner) — the RINGS family renders as premium SVG collectible art
  // (RingArt): layered chrome/gold/titanium, faceted crystals, neon energy
  // and subtle animation. Ring IDs/unlock/equip are unchanged. Frame-kind
  // defs keep the classic CSS band below.
  if (variant === "ring" && isRingDef(def)) {
    return <RingArt def={def} className={className}>{children}</RingArt>;
  }
  // P184 R2 (owner) — kind "frame" worn ON THE AVATAR renders as ORNAMENTAL
  // SVG art (laurel wreaths / winged crests / crowns — the game circle-frame
  // look), not the plain band. The card variant keeps the CSS band below.
  if (variant === "ring" && (def.kind ?? "frame") === "frame") {
    return <FrameArt def={def} className={className}>{children}</FrameArt>;
  }
  if (variant === "card") {
    // P77 user request — frame band: a THICK RECTANGULAR band
    // (7px gradient body + a crisp bright inner edge line + a soft outer
    // glow) with the frame NAME as a gold nameplate centered on the bottom
    // band — like a nameplate
    return (
      <div
        // P178 — data-frame/data-variant let frame-specific CSS layers (the
        // CEO engraved band + glint) target exactly one frame without touching
        // any other frame's markup.
        data-frame={def.id}
        data-variant={variant}
        className={cn("relative w-full rounded-lg p-[7px]", className)}
        style={{
          background: def.ring,
          boxShadow: def.glow
            ? `inset 0 0 0 1px ${def.edge}, 0 0 24px ${def.glow}`
            : `inset 0 0 0 1px ${def.edge}`,
        }}
      >
        {def.shimmer && <span className="it-award-sheen-card" aria-hidden="true" />}
        {/* small rounding squashes the child card's rounded-3xl corners — the
            band reads as one clean PUBG rectangle with no corner notches.
            P121 — award frames add the innerRing as a second metal hairline
            around the card body; trader-year layers innerRing2 too and
            carries the slow championship sheen. */}
        <div
          className={cn("overflow-hidden rounded-[5px]", (def.innerRing || def.innerRing2) && "rounded-[7px] p-[2px]")}
          style={(def.innerRing || def.innerRing2)
            ? { background: def.innerRing ?? def.innerRing2, boxShadow: `inset 0 0 0 1px ${def.edge}` }
            : { boxShadow: `inset 0 0 0 1.5px ${def.edge}, inset 0 0 0 3px rgba(0,0,0,0.35)` }}
        >
          {def.innerRing && def.innerRing2 ? (
            <div className="rounded-[5px] p-[1px]" style={{ background: def.innerRing2 }}>
              {children}
            </div>
          ) : (
            children
          )}
        </div>
        {/* P90.5 — PUBG corner brackets: bright L-shaped reinforcements at the
            four corners of the band (per-frame accent color) */}
        {(def.corners ? ["-top-[3px] -left-[3px] border-t-2 border-l-2 rounded-tl-md",
                         "-top-[3px] -right-[3px] border-t-2 border-r-2 rounded-tr-md",
                         "-bottom-[3px] -left-[3px] border-b-2 border-l-2 rounded-bl-md",
                         "-bottom-[3px] -right-[3px] border-b-2 border-r-2 rounded-br-md"] : []).map((pos) => (
          <span key={pos} className={cn("pointer-events-none absolute h-4 w-4", pos)}
            style={{ borderColor: def.corners, filter: `drop-shadow(0 0 3px ${def.corners})` }} />
        ))}
        {/* nameplate on the bottom band, dead-center (PUBG look) — the label
            speaks the TIER'S color (P90.5): Rookie slate-blue, VIP gold, … */}
        {plate && (
          <span
            className={cn(
              "absolute left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border font-black uppercase",
              compact
                ? "-bottom-[7px] max-w-[min(100%,150px)] truncate px-2 py-[1px] text-[8px] tracking-[0.14em]"
                : "-bottom-[9px] px-3 py-[2px] text-[11px] tracking-[0.22em]",
            )}
            style={{
              color: def.labelText,
              borderColor: def.labelBorder,
              background: "linear-gradient(180deg, rgba(28,22,8,0.96), rgba(10,8,3,0.96))",
              textShadow: `0 0 8px ${def.labelBorder}`,
              boxShadow: "0 2px 10px rgba(0,0,0,0.55)",
            }}
          >
            {def.name}
          </span>
        )}
      </div>
    );
  }
  return (
    // P121.1 (owner) — the band was thinned from 3px to 2px (the gap grew to
    // 12px so the 14px footprint and the avatar size stay identical).
    // P121.2 — award frames can carry up to TWO inner hairline rings:
    //   innerRing  = 2px second metal (trader-month, trader-year)
    //   innerRing2 = 1px third metal (trader-year only — the championship
    //                bezel). 2+2+1+9 = the same 14px footprint.
    // The sheen overlay sits on the OUTER container and is mask-limited to
    // the metal band itself — the avatar area is never painted over.
    <div
      data-frame={def.id}
      data-variant={variant}
      className={cn("relative mx-auto w-fit rounded-full p-[2px]", className)}
      style={{
        background: def.ring,
        boxShadow: def.glow
          ? `inset 0 0 0 1px ${def.edge}, 0 0 14px ${def.glow}`
          : `inset 0 0 0 1px ${def.edge}`,
      }}
    >
      {def.shimmer && <span className="it-award-sheen" aria-hidden="true" />}
      {def.innerRing ? (
        <div className="rounded-full p-[2px]" style={{ background: def.innerRing }}>
          {def.innerRing2 ? (
            <div className="rounded-full p-[1px]" style={{ background: def.innerRing2 }}>
              <div className="rounded-full p-[9px]">{children}</div>
            </div>
          ) : (
            <div className="rounded-full p-[9px]">{children}</div>
          )}
        </div>
      ) : (
        <div className="rounded-full p-[12px]">{children}</div>
      )}
    </div>
  );
}

/** Small circular gallery swatch — the ring around a soft token dot. */
export function FrameSwatch({ frame, className }: { frame: string; className?: string }) {
  const def = getFrame(frame);
  if (!def) return null;
  return (
    <span
      className={cn("inline-flex h-10 w-10 items-center justify-center rounded-full p-[3px]", className)}
      style={{ background: def.ring, boxShadow: def.glow ? `0 0 10px ${def.glow}` : undefined }}
    >
      <span className="flex h-full w-full items-center justify-center rounded-full bg-background" style={{ boxShadow: `inset 0 0 0 1px ${def.edge}` }}>
        <span className="h-3 w-3 rounded-full" style={{ background: def.ring }} />
      </span>
    </span>
  );
}
