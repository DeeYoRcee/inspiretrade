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
  { id: "gold", name: "Gold", src: "/videos/gold.mp4", tint: "linear-gradient(140deg, #0d0703, #7a4a08 55%, #b3730f)" },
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
  { id: "nebula", name: "Nebula", src: "/videos/nebula.mp4", tint: "linear-gradient(140deg, #0c0316, #5b1785 55%, #9b2fa8)" },
  // P112 owner request — the storm-rider cinematic loop replaces the retired
  // crossed-swords loop under the "Sword" name (Veo watermark cropped off)
  { id: "sword", name: "Sword", src: "/videos/sword.mp4", tint: "linear-gradient(140deg, #0a0f08, #1e3320 55%, #3a5a3a)" },
  { id: "storm", name: "Storm", src: "/videos/storm.mp4", tint: "linear-gradient(140deg, #0a0a10, #262838 55%, #1c2a52)" },
  { id: "embers", name: "Embers", src: "/videos/embers.mp4", tint: "linear-gradient(140deg, #0c0503, #301006 55%, #7a3008)" },
  { id: "f1", name: "Formula 1", src: "/videos/f1.mp4", tint: "linear-gradient(140deg, #120404, #7a1414 55%, #b3270f)" },
  // P135 owner request — three new wallpapers (2 silent loops + 1 image).
  // GT3 RS and Force await their files — only entries with delivered assets ship.
  { id: "fallen-knight", name: "Fallen Knight", src: "/videos/fallen-knight.mp4", tint: "linear-gradient(140deg, #0a0d12, #2c3844 55%, #4c5a6b)" },
  { id: "warrior", name: "Warrior", src: "/videos/warrior.mp4", tint: "linear-gradient(140deg, #04070d, #12253d 55%, #1f3d5c)" },
  { id: "rb22", name: "RB22", src: "/backgrounds/rb22.jpg", tint: "linear-gradient(140deg, #0a0a0c, #1d2530 55%, #3d1418)" },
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
  opacity = 0.5,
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
