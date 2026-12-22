/**
 * Steam-style site-provided animated profile backgrounds.
 * Videos are small looping MP4s served from /public/videos — the user picks
 * one from the site gallery (no uploads). The choice is stored in RTDB at
 * `users/{uid}/profile/background` and copied into the public-profile snapshot.
 */

export interface ProfileBackground {
  id: string;
  name: string;
  src: string;
  /** fallback preview gradient while the video loads */
  tint: string;
  /** P66 — optional animated overlay class (storm / petals) for image picks */
  fx?: string;
}

export const PROFILE_BACKGROUNDS: ProfileBackground[] = [
  // "ocean" removed per user request (P66) — profiles still carrying the id
  // fall through getProfileBackground() to the plain look
  // P83 — the two ORIGINAL picks return by owner request (skywalker as the
  // static JPG it always was, knight as its animated castle loop), and the
  // two newest P81 gradient picks (vortex, quantum) retire. Profiles carrying
  // a retired id fall through to the plain look.
  // P84.1 — the owner meant the ORIGINAL knight artwork: the armored knight
  // in the flower field (knight.jpg) with its animated petals overlay — the
  // exact P66 entry. The crossed-swords loop (sword.mp4) stays with the
  // Knight THEME backdrop only. void, obsidian and pulse remain retired.
  { id: "skywalker", name: "Skywalker", src: "/backgrounds/skywalker.jpg", tint: "linear-gradient(140deg, #04060f, #0d1b3e 55%, #14264f)", fx: "bg-fx-storm" },
  { id: "knight", name: "Knight", src: "/backgrounds/knight.jpg", tint: "linear-gradient(140deg, #120a06, #3a2313 55%, #6b3d1a)", fx: "bg-fx-petals" },
  // P146 — the owner's REAL "Sword Girl" clip now ships (the old procedural
  // crossed-swords placeholder retired); its slot tint is BLUE per the brief.
  // P146 — owner color brief locked per slot: Rainy Traffic brown/amber,
  // Vanquished Knight PINK/black on the owner's own clip (knight.mp4).
  { id: "rain-traffic", name: "Rainy Traffic", src: "/videos/rain-traffic.mp4", tint: "linear-gradient(140deg, #140f06, #8a5a1c 55%, #c9a227)" },
  { id: "silver-surfer", name: "Silver Surfer", src: "/videos/silver-surfer.mp4", tint: "linear-gradient(140deg, #060608, #3f3f46 55%, #a1a1aa)" },
  { id: "porsche", name: "Porsche", src: "/videos/porsche-rs.mp4", tint: "linear-gradient(140deg, #0a0a0c, #3f3f46 55%, #d4d4d8)" },
  { id: "vanquished-knight", name: "Vanquished Knight", src: "/videos/knight.mp4", tint: "linear-gradient(140deg, #0f0106, #9d174d 55%, #ec4899)" },
  { id: "sword", name: "Sword Girl", src: "/videos/sword.mp4", tint: "linear-gradient(140deg, #030a18, #1d4ed8 55%, #60a5fa)" },
  // P146 — the three NEW owner clips join the profile catalog (same three
  // surfaces as the themes: terminal background, dashboard theme, profile)
  { id: "blindfold", name: "Blindfold", src: "/videos/blindfold.mp4", tint: "linear-gradient(140deg, #120e02, #a16207 55%, #eab308)" },
  { id: "cs2-nuke", name: "CS2 Nuke", src: "/videos/cs2-nuke.mp4", tint: "linear-gradient(140deg, #060b14, #1e3a5f 55%, #7dd3fc)", fx: "bg-fx-snow" },
  { id: "liquid", name: "Liquid", src: "/videos/liquid.mp4", tint: "linear-gradient(140deg, #05070a, #475569 55%, #cbd5e1)" },
  // P150 — the four new owner clips join the profile catalog (same three
  // surfaces as the themes; tints follow the P150 color brief: green, gray,
  // magenta, blue — Queen magenta chosen for the clip's own neon palette)
  { id: "seamless", name: "Seamless", src: "/videos/seamless.mp4", tint: "linear-gradient(140deg, #030c07, #0f5132 55%, #1d8a55)" },
  { id: "lake", name: "Lake", src: "/videos/lake.mp4", tint: "linear-gradient(140deg, #04070a, #223041 55%, #46586e)" },
  { id: "queen", name: "Queen", src: "/videos/queen.mp4", tint: "linear-gradient(140deg, #0d020a, #86185f 55%, #e754a8)" },
  { id: "moonlight", name: "Moonlight", src: "/videos/moonlight.mp4", tint: "linear-gradient(140deg, #020a18, #1d4ed8 55%, #60a5fa)" },
  { id: "storm", name: "Storm", src: "/videos/storm.mp4", tint: "linear-gradient(140deg, #0a0a10, #262838 55%, #1c2a52)" },
  { id: "embers", name: "Embers", src: "/videos/embers.mp4", tint: "linear-gradient(140deg, #0c0503, #301006 55%, #7a3008)" },
  { id: "f1", name: "Formula 1", src: "/videos/f1.mp4", tint: "linear-gradient(140deg, #120404, #7a1414 55%, #b3270f)" },
  // P137 owner request — the P135 video loops retire (rough in the terminal,
  // cropped at the edges); the SAME three slots now carry the owner-supplied
  // high-quality wallpapers (static, cover-fit, centered — never gapped or
  // cropped at the top/bottom). The ids are STABLE: saved picks keep working.
  { id: "fallen-knight", name: "Fallen Crown", src: "/backgrounds/fallen-crown.jpg", tint: "linear-gradient(140deg, #0a0b0e, #23262e 55%, #3a3f4b)" },
  { id: "warrior", name: "Crimson Moon", src: "/backgrounds/crimson-moon.jpg", tint: "linear-gradient(140deg, #0c0406, #3d0d18 55%, #6b1420)" },
  { id: "rb22", name: "GT3 RS", src: "/backgrounds/gt3-rs.jpg", tint: "linear-gradient(140deg, #0b0b0d, #26282e 55%, #43464f)" },
  // P157 — the four newest owner clips join the profile catalog (same three
  // surfaces as the themes). Owner color brief: Campfire ORANGE/gray,
  // Mountains dark-GREEN/black, Rainy City PURPLE/black, Fallen Knight HD
  // gray/orange (the new enhanced clip; the old Fallen Crown jpg pick keeps
  // its own slot untouched).
  { id: "campfire", name: "Campfire", src: "/videos/campfire.mp4", tint: "linear-gradient(140deg, #160c05, #7a4018 55%, #d97b2a)" },
  { id: "mountains", name: "Mountains", src: "/videos/mountains.mp4", tint: "linear-gradient(140deg, #030c07, #14503a 55%, #2f8a5f)" },
  { id: "rainy-city", name: "Rainy City", src: "/videos/rainy-city.mp4", tint: "linear-gradient(140deg, #0d0618, #4c2a85 55%, #8b5cf6)" },
  { id: "fallen-knight-hd", name: "Fallen Knight", src: "/videos/fallen-knight-hd.mp4", tint: "linear-gradient(140deg, #120c0a, #6e441a 55%, #c97a2e)" },
  // P217 (owner) — the 41-43 level band: the three owner car wallpapers join
  // the catalog (static JPG picks, cover-fit). Gating lives in cosmetics.ts
  // LEVEL_PROFILE_BG_MIN.
  { id: "lamborghini", name: "Lamborghini", src: "/backgrounds/lamborghini.jpg", tint: "linear-gradient(140deg, #0c0a04, #3d2a08 55%, #8a6d1c)" },
  { id: "mercedes", name: "Mercedes", src: "/backgrounds/mercedes.jpg", tint: "linear-gradient(140deg, #080a0d, #1c2836 55%, #4a5d73)" },
  { id: "bmw", name: "BMW", src: "/backgrounds/bmw.jpg", tint: "linear-gradient(140deg, #06080c, #16324f 55%, #2e6da4)" },
];

export function getProfileBackground(id: string | null | undefined): ProfileBackground | null {
  if (!id) return null;
  const hit = PROFILE_BACKGROUNDS.find((b) => b.id === id);
  if (hit) return hit;
  // owner UPLOAD: `media:{hash}` streams from the content-addressed store —
  // public (no auth) so signed-out visitors on /@username see it too
  const mediaMatch = /^media:([a-f0-9]{8,64})$/i.exec(id);
  if (mediaMatch) {
    return {
      id,
      name: "Upload",
      src: `/api/admin?action=media-get&id=${mediaMatch[1]}`,
      tint: "linear-gradient(140deg, #0b0d12, #23262e 60%, #14161c)",
    };
  }
  // owner custom background: a direct image/video URL stored instead of a catalog id
  if (/^https?:\/\//i.test(id)) {
    return { id, name: "Custom", src: id, tint: "linear-gradient(140deg, #0b0d12, #23262e 60%, #14161c)" };
  }
  return null;
}

function isImageUrl(src: string): boolean {
  return /\.(png|jpe?g|webp|gif|avif|svg)(\?|#|$)/i.test(src);
}

/**
 * Muted looping <video> for a background. Render inside a relatively
 * positioned container; the caller overlays its own gradient for contrast.
 */
export function BackgroundVideo({
  background,
  className,
  // P157 — profile videos play CLEARER (owner: nothing dim): 0.5 → 0.72
  opacity = 0.72,
}: {
  background: ProfileBackground;
  className?: string;
  opacity?: number;
}) {
  // custom backgrounds may be a plain IMAGE url — render that without looping
  if (isImageUrl(background.src)) {
    return (
      <>
        <img
          src={background.src}
          alt=""
          aria-hidden
          className={className}
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
            opacity,
            pointerEvents: "none",
          }}
        />
        {background.fx && <div aria-hidden className={`pointer-events-none absolute inset-0 overflow-hidden ${background.fx}`} />}
      </>
    );
  }
  return (
    <video
      src={background.src}
      autoPlay
      loop
      muted
      playsInline
      preload="metadata"
      aria-hidden
      className={className}
      style={{
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        objectFit: "cover",
        opacity,
        pointerEvents: "none",
      }}
    />
  );
}
