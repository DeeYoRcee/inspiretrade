import { useEffect, useRef } from "react";
import { usePerfTier, SCENE_LIMITS } from "@/lib/use-perf-tier";
import { useTheme } from "@/lib/theme-context";
import { useTerminalSettings } from "@/lib/terminal-settings";
import { NewYearGarland } from "@/components/landing/NewYearGarland";

/**
 * Steam-style animated theme backdrop. Two kinds of scene:
 *  - video themes (f1) play their looping mp4 behind the whole app,
 *    dimmed by a readability veil so every text layer stays crisp;
 *  - the money theme is a CANVAS scene (Phase 29-UI): the old money.mp4 mixed
 *    flipping gold coins into the falling bills and the veil washed both out.
 *    The new scene draws ONLY falling $ bills — larger, brighter, sharper —
 *    and keeps a much lighter veil. requestAnimationFrame pauses when the
 *    document is hidden so a background tab never burns battery.
 */
const THEME_VIDEOS: Record<string, { src: string; opacity: number; veil: string; snow?: boolean }> = {
  f1: { src: "/videos/f1.mp4", opacity: 0.88, veil: "linear-gradient(180deg, rgba(18,4,4,0.26), rgba(60,8,8,0.13) 45%, rgba(18,4,4,0.28))" },
  // P146 — veils follow the OWNER's locked color brief: Rainy Traffic
  // brown/amber, Vanquished Knight pink/black, Sword Girl blue, Blindfold
  // yellow/black, CS2 Nuke EXACTLY the Snow palette (+ snowfall overlay),
  // Liquid silver on black. Every entry ships its real owner-supplied video.
  // P157 — SECOND CLARITY PASS (owner: "tiniq qilib qo'ya qol, xira qilib
  // qoyma"): opacity 0.78 → 0.88 and every veil sheds another ~35% of its
  // darkening alpha — hues (the owner color briefs) stay intact.
  // P152 — CLARITY PASS (owner: "hamma videolar xira bo'lib qoldi"): every
  // clip now plays at opacity 0.78 (was 0.55) and every veil sheds ~35% of
  // its darkening alpha — the hue stops (the color brief) are unchanged, so
  // the videos read sharp and bright while text still stays crisp.
  "rain-traffic": { src: "/videos/rain-traffic.mp4", opacity: 0.88, veil: "linear-gradient(180deg, rgba(20,13,4,0.23), rgba(158,108,26,0.10) 45%, rgba(16,11,4,0.25))" },
  "silver-surfer": { src: "/videos/silver-surfer.mp4", opacity: 0.88, veil: "linear-gradient(180deg, rgba(5,5,8,0.25), rgba(56,56,66,0.10) 45%, rgba(4,4,6,0.26))" },
  porsche: { src: "/videos/porsche-rs.mp4", opacity: 0.88, veil: "linear-gradient(180deg, rgba(8,8,10,0.17), rgba(44,44,54,0.06) 45%, rgba(6,6,8,0.19))" },
  "vanquished-knight": { src: "/videos/knight.mp4", opacity: 0.88, veil: "linear-gradient(180deg, rgba(13,2,8,0.23), rgba(190,24,109,0.11) 45%, rgba(8,1,6,0.26))" },
  "sword-girl": { src: "/videos/sword.mp4", opacity: 0.88, veil: "linear-gradient(180deg, rgba(3,8,19,0.23), rgba(29,78,216,0.11) 45%, rgba(2,6,15,0.26))" },
  blindfold: { src: "/videos/blindfold.mp4", opacity: 0.88, veil: "linear-gradient(180deg, rgba(15,11,2,0.23), rgba(202,138,4,0.10) 45%, rgba(11,8,2,0.26))" },
  // P146 — CS2 Nuke rides the Snow palette and gets the SAME canvas snowfall
  // the Snow theme has (owner: "snowlarham qosh bunga")
  "cs2-nuke": { src: "/videos/cs2-nuke.mp4", opacity: 0.88, veil: "linear-gradient(180deg, rgba(6,11,20,0.17), rgba(20,40,70,0.06) 45%, rgba(6,11,20,0.19))", snow: true },
  liquid: { src: "/videos/liquid.mp4", opacity: 0.88, veil: "linear-gradient(180deg, rgba(5,6,9,0.20), rgba(148,163,184,0.08) 45%, rgba(4,5,8,0.23))" },
  // P150 — four new owner clips, SAME three surfaces as before. Owner color
  // brief: Seamless dark-GREEN/black (plus black), Lake dark-GRAY/black,
  // Moonlight blue, Queen — owner left the color to us: the clip's own
  // magenta/pink neon on black.
  seamless: { src: "/videos/seamless.mp4", opacity: 0.88, veil: "linear-gradient(180deg, rgba(4,14,9,0.23), rgba(16,90,55,0.10) 45%, rgba(3,10,7,0.26))" },
  lake: { src: "/videos/lake.mp4", opacity: 0.88, veil: "linear-gradient(180deg, rgba(5,8,11,0.23), rgba(46,56,70,0.08) 45%, rgba(4,6,9,0.26))" },
  queen: { src: "/videos/queen.mp4", opacity: 0.88, veil: "linear-gradient(180deg, rgba(12,3,10,0.23), rgba(157,23,77,0.10) 45%, rgba(8,1,6,0.26))" },
  moonlight: { src: "/videos/moonlight.mp4", opacity: 0.88, veil: "linear-gradient(180deg, rgba(3,10,22,0.23), rgba(29,78,216,0.10) 45%, rgba(2,7,16,0.26))" },
  // P157 — the four newest owner clips (same three surfaces as every
  // previous set). Owner color brief: Campfire ORANGE/gray, Mountains
  // dark-GREEN/black, Rainy City PURPLE/black, Fallen Knight HD gray/orange.
  campfire: { src: "/videos/campfire.mp4", opacity: 0.88, veil: "linear-gradient(180deg, rgba(20,9,3,0.22), rgba(122,64,12,0.10) 45%, rgba(14,7,3,0.25))" },
  mountains: { src: "/videos/mountains.mp4", opacity: 0.88, veil: "linear-gradient(180deg, rgba(4,13,8,0.23), rgba(20,80,48,0.10) 45%, rgba(3,9,6,0.26))" },
  "rainy-city": { src: "/videos/rainy-city.mp4", opacity: 0.88, veil: "linear-gradient(180deg, rgba(10,4,20,0.22), rgba(107,63,178,0.10) 45%, rgba(6,3,12,0.25))" },
  "fallen-knight-hd": { src: "/videos/fallen-knight-hd.mp4", opacity: 0.88, veil: "linear-gradient(180deg, rgba(14,10,8,0.22), rgba(110,68,26,0.10) 45%, rgba(9,6,4,0.25))" },
};
const MONEY_VEIL = "linear-gradient(180deg, rgba(4,20,13,0.27), rgba(10,50,32,0.10) 45%, rgba(4,20,13,0.30))";

interface Bill {
  x: number; // center x
  y: number; // center y
  vy: number; // fall speed px/s
  size: number; // bill width px
  angle: number; // current rotation
  spin: number; // rad/s
  sway: number; // horizontal sway amplitude
  phase: number; // sway phase
  flip: number; // 3d flip phase
  flipSpeed: number;
  bright: number; // per-bill brightness 0.75..1
}

function drawBill(ctx: CanvasRenderingContext2D, b: Bill, w: number) {
  const halfW = b.size / 2;
  const halfH = b.size * 0.46;
  // 3d flip: scale the bill's height like a spinning sheet
  const squash = Math.abs(Math.cos(b.flip));
  ctx.save();
  ctx.translate(b.x + Math.sin(b.phase) * b.sway, b.y);
  ctx.rotate(b.angle);
  ctx.scale(1, Math.max(squash, 0.12));
  ctx.globalAlpha = 0.92 * b.bright;
  // glow — the crispness the old video lacked
  ctx.shadowColor = "rgba(80, 220, 140, 0.55)";
  ctx.shadowBlur = 14;
  // bill body — bright banknote green
  const grad = ctx.createLinearGradient(-halfW, -halfH, halfW, halfH);
  grad.addColorStop(0, "#e8fff2");
  grad.addColorStop(0.18, "#8ee6a8");
  grad.addColorStop(0.5, "#3ec46d");
  grad.addColorStop(0.85, "#1e9e52");
  grad.addColorStop(1, "#eafff3");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.roundRect(-halfW, -halfH, b.size, halfH * 2, halfW * 0.12);
  ctx.fill();
  ctx.shadowBlur = 0;
  // border + inner frame
  ctx.strokeStyle = "rgba(255,255,255,0.85)";
  ctx.lineWidth = Math.max(1.2, b.size * 0.035);
  ctx.stroke();
  ctx.strokeStyle = "rgba(12,74,38,0.6)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(-halfW * 0.82, -halfH * 0.7, b.size * 0.82, halfH * 1.4, halfW * 0.1);
  ctx.stroke();
  // center seal + denomination
  ctx.fillStyle = "rgba(255,255,255,0.92)";
  ctx.beginPath();
  ctx.ellipse(0, 0, halfW * 0.3, halfH * 0.52, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#0c4a26";
  ctx.font = `bold ${Math.max(9, b.size * 0.34)}px system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("$", 0, b.size * 0.02);
  // corner marks
  ctx.fillStyle = "rgba(12,74,38,0.75)";
  ctx.font = `bold ${Math.max(6, b.size * 0.16)}px system-ui, sans-serif`;
  ctx.fillText("100", -halfW * 0.55, -halfH * 0.42);
  ctx.fillText("100", halfW * 0.55, halfH * 0.42);
  ctx.restore();
}

function MoneyRainCanvas() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const tier = usePerfTier();
  const limits = SCENE_LIMITS[tier];
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let raf = 0;
    let last = performance.now();
    let bills: Bill[] = [];
    const spawn = (w: number, h: number, initial: boolean): Bill => ({
      x: Math.random() * w,
      y: initial ? Math.random() * h : -60,
      vy: 90 + Math.random() * 120,
      size: 34 + Math.random() * 30,
      angle: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 1.6,
      sway: 14 + Math.random() * 30,
      phase: Math.random() * Math.PI * 2,
      flip: Math.random() * Math.PI * 2,
      flipSpeed: 0.8 + Math.random() * 1.6,
      bright: 0.75 + Math.random() * 0.25,
    });
    const resize = () => {
      // P169 — perf tier: DPR 1 + a halved bill budget on weak devices; the
      // ambient drift itself is unchanged (same motion language, fewer actors).
      const dpr = Math.min(window.devicePixelRatio || 1, limits.dprCap);
      canvas.width = Math.floor(canvas.clientWidth * dpr);
      canvas.height = Math.floor(canvas.clientHeight * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = tier === "low"
        ? Math.max(8, Math.min(16, Math.floor(canvas.clientWidth / 90)))
        : Math.max(18, Math.min(34, Math.floor(canvas.clientWidth / 52)));
      bills = Array.from({ length: count }, () => spawn(canvas.clientWidth, canvas.clientHeight, true));
    };
    resize();
    window.addEventListener("resize", resize);
    // P169 — 30fps draw cap. The drift is slow enough that 30 and 60fps are
    // visually indistinguishable, and the halved draw load is what buys back
    // transition FPS on desktop (baseline: 37 idle FPS at 1366px, canvas 26
    // bills × 60fps × DPR 2). The rAF loop still ticks for timing; only the
    // clear+redraw work is throttled.
    let lastDraw = 0;
    const tick = (now: number) => {
      if (now - lastDraw >= limits.frameMs) {
        lastDraw = now;
        const dt = Math.min((now - last) / 1000, 0.05);
        last = now;
        const w = canvas.clientWidth;
        const h = canvas.clientHeight;
        ctx.clearRect(0, 0, w, h);
        for (const b of bills) {
          b.y += b.vy * dt;
          b.angle += b.spin * dt;
          b.flip += b.flipSpeed * dt;
          b.phase += dt * 1.2;
          if (b.y - b.size > h) Object.assign(b, spawn(w, h, false));
          drawBill(ctx, b, w);
        }
      }
      raf = requestAnimationFrame(tick);
    };
    // P184 (owner) — the theme-spread transition is gone; the canvas runs its
    // own plain rAF loop and simply re-renders on the new theme's next frame
    raf = requestAnimationFrame(tick);
    const onVisibility = () => {
      if (document.hidden) {
        cancelAnimationFrame(raf);
      } else {
        last = performance.now();
        raf = requestAnimationFrame(tick);
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);
  return (
    <div className="pointer-events-none fixed inset-0 z-[-2] overflow-hidden" aria-hidden>
      <canvas ref={canvasRef} className="h-full w-full" />
      <div className="absolute inset-0" style={{ background: MONEY_VEIL }} />
    </div>
  );
}

/**
 * Snow theme scene (P77 user request): a CANVAS snowfall behind the whole
 * app — three depth layers of drifting snowflakes (far = small/slow/dim,
 * near = large/fast/bright with a soft glow), each flake swaying on a sine
 * wind so the fall reads natural instead of a straight ticker. Same
 * battery discipline as Money Rain: rAF pauses when the document is hidden.
 */
import { useReducedMotion } from "framer-motion";
import NewYearScene from "@/components/layout/NewYearScene";

const SNOW_VEIL = "linear-gradient(180deg, rgba(6,11,20,0.26), rgba(20,40,70,0.09) 45%, rgba(6,11,20,0.29))";

interface Flake {
  x: number;
  y: number;
  vy: number; // fall speed px/s
  r: number; // radius px
  sway: number; // horizontal sway amplitude
  phase: number; // sway phase
  bright: number; // per-flake alpha 0.5..1
  glow: boolean; // near flakes glow
  rot: number; // P261 — spin for the 6-arm crystal flakes
  spin: number; // deg/s
}

function SnowCanvas({ veil = SNOW_VEIL }: { veil?: string | null }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const tier = usePerfTier();
  const limits = SCENE_LIMITS[tier];
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return; // static theme only
    let raf = 0;
    let last = performance.now();
    let flakes: Flake[] = [];
    const spawn = (w: number, h: number, initial: boolean, layer: 0 | 1 | 2): Flake => {
      // layer 0 = far, 1 = mid, 2 = near
      const speed = [26 + Math.random() * 22, 48 + Math.random() * 34, 82 + Math.random() * 58][layer];
      const radius = [1 + Math.random() * 1.2, 1.8 + Math.random() * 1.8, 3 + Math.random() * 3][layer];
      return {
        x: Math.random() * w,
        y: initial ? Math.random() * h : -8,
        vy: speed,
        r: radius,
        sway: 8 + Math.random() * (layer === 2 ? 34 : 18),
        phase: Math.random() * Math.PI * 2,
        bright: (layer === 2 ? 0.85 : 0.5) + Math.random() * 0.15,
        glow: layer === 2 && Math.random() < 0.5,
        rot: Math.random() * 360,
        spin: layer > 0 ? (Math.random() - 0.5) * 40 : 0,
      };
    };
    const resize = () => {
      // P169 — perf tier: DPR cap 1 on weak devices; flake budget halved.
      const dpr = Math.min(window.devicePixelRatio || 1, limits.dprCap);
      canvas.width = Math.floor(canvas.clientWidth * dpr);
      canvas.height = Math.floor(canvas.clientHeight * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      const perLayer = tier === "low"
        ? Math.max(7, Math.min(18, Math.floor(w / 76)))
        : Math.max(14, Math.min(40, Math.floor(w / 40)));
      flakes = [0, 1, 2].flatMap((l) => Array.from({ length: perLayer }, () => spawn(w, h, true, l as 0 | 1 | 2)));
    };
    resize();
    window.addEventListener("resize", resize);
    // P169 — the same 30fps draw cap as Money Rain (ambient drift is visually
    // identical at 30fps; glow/shadowBlur arcs are the most expensive ops here).
    let lastDraw = 0;
    const tick = (now: number) => {
      if (now - lastDraw >= limits.frameMs) {
        lastDraw = now;
        const dt = Math.min((now - last) / 1000, 0.05);
        last = now;
        const w = canvas.clientWidth;
        const h = canvas.clientHeight;
        ctx.clearRect(0, 0, w, h);
        // P261 — a slow global wind gust (period ~9s) bends every flake the
        // same direction at the same moment — reads as weather, not dots
        const wind = Math.sin(performance.now() / 9000) * 26;
        for (const f of flakes) {
          f.y += f.vy * dt;
          f.phase += dt * (0.6 + f.r * 0.12);
          f.rot += f.spin * dt;
          const x = f.x + Math.sin(f.phase) * f.sway + wind * (f.r / 4.2) * (f.r > 2 ? 1 : 0.45);
          if (f.y - f.r > h) Object.assign(f, spawn(w, h, false, f.r > 3 ? 2 : f.r > 1.7 ? 1 : 0));
          ctx.globalAlpha = f.bright;
          if (f.glow) {
            ctx.shadowColor = "rgba(190, 225, 255, 0.9)";
            ctx.shadowBlur = f.r > 3.6 ? 16 : 10; // P261 — foreground depth-of-field
          }
          ctx.fillStyle = "#eaf4ff";
          if (f.r > 2.4) {
            // P261 — larger flakes are six-arm crystals that gently spin
            ctx.save();
            ctx.translate(x, f.y);
            ctx.rotate((f.rot * Math.PI) / 180);
            ctx.strokeStyle = f.glow ? "rgba(223, 240, 255, 0.95)" : "rgba(223, 240, 255, 0.75)";
            ctx.lineWidth = Math.max(0.7, f.r * 0.28);
            for (let a = 0; a < 6; a++) {
              const ang = (a * Math.PI) / 3;
              const tipX = Math.cos(ang) * f.r * 1.9;
              const tipY = Math.sin(ang) * f.r * 1.9;
              ctx.beginPath();
              ctx.moveTo(0, 0);
              ctx.lineTo(tipX, tipY);
              ctx.stroke();
              ctx.beginPath();
              ctx.moveTo(tipX, tipY);
              ctx.lineTo(tipX - Math.cos(ang - 0.7) * f.r * 0.8, tipY - Math.sin(ang - 0.7) * f.r * 0.8);
              ctx.stroke();
              ctx.beginPath();
              ctx.moveTo(tipX, tipY);
              ctx.lineTo(tipX - Math.cos(ang + 0.7) * f.r * 0.8, tipY - Math.sin(ang + 0.7) * f.r * 0.8);
              ctx.stroke();
            }
            ctx.fillStyle = "rgba(240, 248, 255, 0.9)";
            ctx.beginPath();
            ctx.arc(0, 0, f.r * 0.55, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
            ctx.globalAlpha = 1;
            if (f.glow) ctx.shadowBlur = 0;
            continue;
          }
          ctx.beginPath();
          ctx.arc(x, f.y, f.r, 0, Math.PI * 2);
          ctx.fill();
          ctx.shadowBlur = 0;
        }
        ctx.globalAlpha = 1;
      }
      raf = requestAnimationFrame(tick);
    };
    // P184 (owner) — the theme-spread transition is gone; the canvas runs its
    // own plain rAF loop and simply re-renders on the new theme's next frame
    raf = requestAnimationFrame(tick);
    const onVisibility = () => {
      if (document.hidden) {
        cancelAnimationFrame(raf);
      } else {
        last = performance.now();
        raf = requestAnimationFrame(tick);
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);
  return (
    <div className="pointer-events-none fixed inset-0 z-[-2] overflow-hidden" aria-hidden>
      <canvas ref={canvasRef} className="h-full w-full" />
      {veil && <div className="absolute inset-0" style={{ background: veil }} />}
    </div>
  );
}

export function ThemeBackdrop() {
  const reducedMotion = useReducedMotion();

  const { theme } = useTheme();
  const { themeBackdrop } = useTerminalSettings().appearance;
  // P172 (owner, item 5) — a theme change APPEARS with a smooth fade instead
  // of popping: key={theme} remounts the backdrop, the CSS class fades it in.
  if (theme === "money") {
    return themeBackdrop ? <div key={theme} className="it-theme-fade fixed inset-0 z-[-2] pointer-events-none"><MoneyRainCanvas /></div> : null;
  }
  if (theme === "snow") {
    return (
      <>
        {themeBackdrop ? <div key={theme} className="it-theme-fade fixed inset-0 z-[-2] pointer-events-none"><SnowCanvas /></div> : null}
        {/* P202 (owner) — the Snow theme gets its New Year decorations: a
            strand of twinkling garland lights across the top edge */}
        <NewYearGarland className="fixed inset-x-0 top-0 z-40" />
        {/* P261 — full Christmas scenery: trees, Santa, snowman, gifts,
            bokeh — all BEHIND app content, snow-theme only */}
        <NewYearScene reduced={reducedMotion === true} />
      </>
    );
  }
  // P143 — the three static wallpaper themes RETIRED from the site-theme
  // set (owner request): the backdrop now plays video themes only, and the
  // wallpapers live on in the profile-background catalog.
  const conf = THEME_VIDEOS[theme];
  if (!conf || !themeBackdrop) return null;
  return (
    <>
      <div key={theme} className="it-theme-fade pointer-events-none fixed inset-0 z-[-2] overflow-hidden" aria-hidden>
        <video
          src={conf.src}
          autoPlay
          loop
          muted
          playsInline
          preload="auto"
          className="h-full w-full object-cover"
          style={{ opacity: conf.opacity }}
        />
        {/* readability veil — keeps the theme mood while text stays crisp */}
        <div className="absolute inset-0" style={{ background: conf.veil }} />
      </div>
      {/* P146 — CS2 Nuke stacks the Snow theme's canvas snowfall OVER its
          snowy-night video (veil:null — the video's own veil already ran) */}
      {conf.snow && <SnowCanvas veil={null} />}
    </>
  );
}
