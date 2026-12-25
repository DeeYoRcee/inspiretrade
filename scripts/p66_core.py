#!/usr/bin/env python3
"""P66 — title, All-settings, profile backgrounds (skywalker/knight), CR7 + Knight themes."""
import sys

def patch(path, pairs, label):
    s = open(path).read()
    for i, (a, b) in enumerate(pairs):
        n = s.count(a)
        if n == 0 and s.count(b) >= 1:
            continue
        if n != 1:
            print(f"FAIL {label} #{i}: count={n}"); sys.exit(1)
        s = s.replace(a, b)
    open(path, "w").write(s)
    print(f"ok: {label}")

# ============ 1) index.html titles ============
IH = "client/index.html"
patch(IH, [
    ('<title>InspireTrade — Everything is here</title>',
     '<title>InspireTrade - Everything about trading is here</title>'),
    ('<meta property="og:title" content="InspireTrade — Everything is here" />',
     '<meta property="og:title" content="InspireTrade - Everything about trading is here" />'),
    ('<meta name="twitter:title" content="InspireTrade — Everything is here" />',
     '<meta name="twitter:title" content="InspireTrade - Everything about trading is here" />'),
], "index.html titles")

# ============ 2) theme-context: cr7 + knight ============
TC = "client/src/lib/theme-context.tsx"
patch(TC, [
    ('export const THEMES = ["dark", "light", "ocean", "forest", "vader", "neon", "cosmos", "money", "f1"] as const;',
     'export const THEMES = ["dark", "light", "ocean", "forest", "vader", "cr7", "knight", "neon", "cosmos", "money", "f1"] as const;'),
    ('''  vader: "Skywalker",
  neon: "Neon Grid",''',
     '''  vader: "Skywalker",
  cr7: "CR7",
  knight: "Knight",
  neon: "Neon Grid",'''),
    ('''const colors: Record<Theme, string> = { dark: "#0a0a0f", light: "#f6f8fa", ocean: "#07131f", forest: "#0b1711", vader: "#050505", neon: "#0d0618", cosmos: "#05060f", money: "#04140d", f1: "#120404" };''',
     '''const colors: Record<Theme, string> = { dark: "#0a0a0f", light: "#f6f8fa", ocean: "#07131f", forest: "#0b1711", vader: "#050505", cr7: "#0b0505", knight: "#07080c", neon: "#0d0618", cosmos: "#05060f", money: "#04140d", f1: "#120404" };'''),
], "theme-context cr7 knight")

# ============ 3) profile-backgrounds: ocean → skywalker + knight ============
PB = "client/src/lib/profile-backgrounds.tsx"
patch(PB, [
    ('''export interface ProfileBackground {
  id: string;
  name: string;
  src: string;
  /** fallback preview gradient while the video loads */
  tint: string;
}''',
     '''export interface ProfileBackground {
  id: string;
  name: string;
  src: string;
  /** fallback preview gradient while the video loads */
  tint: string;
  /** P66 — optional animated overlay class (storm / petals) for image picks */
  fx?: string;
}'''),
    ('''  { id: "gold", name: "Gold", src: "/videos/gold.mp4", tint: "linear-gradient(140deg, #0d0703, #7a4a08 55%, #b3730f)" },
  { id: "ocean", name: "Ocean", src: "/videos/ocean.mp4", tint: "linear-gradient(140deg, #020a14, #0a3d66 55%, #0b7f9e)" },
  { id: "nebula", name: "Nebula", src: "/videos/nebula.mp4", tint: "linear-gradient(140deg, #0c0316, #5b1785 55%, #9b2fa8)" },''',
     '''  { id: "gold", name: "Gold", src: "/videos/gold.mp4", tint: "linear-gradient(140deg, #0d0703, #7a4a08 55%, #b3730f)" },
  // "ocean" removed per user request (P66) — profiles still carrying the id
  // fall through getProfileBackground() to the plain look
  // P66 user request: image picks with animated overlays
  { id: "skywalker", name: "Skywalker", src: "/backgrounds/skywalker.jpg", tint: "linear-gradient(140deg, #050507, #17171d 55%, #0a0a0c)", fx: "bg-fx-storm" },
  { id: "knight", name: "Knight", src: "/backgrounds/knight.jpg", tint: "linear-gradient(140deg, #120a06, #3a2313 55%, #6b3d1a)", fx: "bg-fx-petals" },
  { id: "nebula", name: "Nebula", src: "/videos/nebula.mp4", tint: "linear-gradient(140deg, #0c0316, #5b1785 55%, #9b2fa8)" },'''),
], "profile-backgrounds catalog")

# BackgroundVideo: render the fx overlay for both branches
s = open(PB).read()
a = '''  // custom backgrounds may be a plain IMAGE url — render that without looping
  if (isImageUrl(background.src)) {
    return (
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
}'''
b = '''  // custom backgrounds may be a plain IMAGE url — render that without looping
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
}'''
assert s.count(a) == 1, "BackgroundVideo img branch"
open(PB, "w").write(s.replace(a, b))
print("ok: BackgroundVideo fx")

# ============ 4) ProfilePresentation: shared renderer + fx ============
PP = "client/src/components/public-profile/ProfilePresentation.tsx"
patch(PP, [
    ('import { getProfileBackground } from "@/lib/profile-backgrounds";',
     'import { getProfileBackground, BackgroundVideo } from "@/lib/profile-backgrounds";'),
    ('''        {background && (
          <>
            <video
              src={background.src}
              autoPlay
              loop
              muted
              playsInline
              preload="metadata"
              aria-hidden
              className="absolute inset-0 -z-10 h-full w-full object-cover opacity-55"
            />
            <div className="absolute inset-0 -z-10 bg-gradient-to-t from-slate-950/85 via-slate-950/35 to-slate-950/45" />
          </>
        )}''',
     '''        {background && (
          <>
            {/* P66 — shared renderer: handles video AND image picks (+ the
                animated fx overlay that comes with image picks) */}
            <BackgroundVideo background={background} opacity={0.55} className="absolute inset-0 -z-10 h-full w-full object-cover" />
            <div className="absolute inset-0 -z-10 bg-gradient-to-t from-slate-950/85 via-slate-950/35 to-slate-950/45" />
          </>
        )}'''),
], "ProfilePresentation")

# ============ 5) ProfilePage: shared renderer + fx ============
PG = "client/src/pages/ProfilePage.tsx"
patch(PG, [
    ('import { getProfileBackground, PROFILE_BACKGROUNDS } from "@/lib/profile-backgrounds";',
     'import { getProfileBackground, PROFILE_BACKGROUNDS, BackgroundVideo } from "@/lib/profile-backgrounds";'),
    ('''        {profileBackground && (
          <>
            <video
              src={profileBackground.src}
              autoPlay
              loop
              muted
              playsInline
              preload="metadata"
              aria-hidden
              className="absolute inset-0 -z-10 h-full w-full object-cover opacity-55"
            />
            <div className="absolute inset-0 -z-10 bg-gradient-to-t from-background/80 via-background/20 to-background/40" />
          </>
        )}''',
     '''        {profileBackground && (
          <>
            {/* P66 — shared renderer: video AND image picks + fx overlay */}
            <BackgroundVideo background={profileBackground} opacity={0.55} className="absolute inset-0 -z-10 h-full w-full object-cover" />
            <div className="absolute inset-0 -z-10 bg-gradient-to-t from-background/80 via-background/20 to-background/40" />
          </>
        )}'''),
], "ProfilePage")

print("ALL P66 CORE PATCHES APPLIED")
