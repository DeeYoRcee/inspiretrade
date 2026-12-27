#!/usr/bin/env python3
"""P261: snowfall realism upgrade (wind gust, spinning crystal flakes, DOF)."""
p = "client/src/components/layout/ThemeBackdrop.tsx"
s = open(p).read()

old1 = """interface Flake {
  x: number;
  y: number;
  vy: number; // fall speed px/s
  r: number; // radius px
  sway: number; // horizontal sway amplitude
  phase: number; // sway phase
  bright: number; // per-flake alpha 0.5..1
  glow: boolean; // near flakes glow
}"""
assert old1 in s, "flake type"
new1 = old1 + """
  rot: number; // P261 — spin for the 6-arm crystal flakes
  spin: number; // deg/s"""
s = s.replace(old1, new1, 1)

old2 = """        bright: (layer === 2 ? 0.85 : 0.5) + Math.random() * 0.15,
        glow: layer === 2 && Math.random() < 0.5,
      };
    };"""
assert old2 in s, "spawn"
new2 = """        bright: (layer === 2 ? 0.85 : 0.5) + Math.random() * 0.15,
        glow: layer === 2 && Math.random() < 0.5,
        rot: Math.random() * 360,
        spin: layer > 0 ? (Math.random() - 0.5) * 40 : 0,
      };
    };"""
s = s.replace(old2, new2, 1)

old3 = """        const w = canvas.clientWidth;
        const h = canvas.clientHeight;
        ctx.clearRect(0, 0, w, h);
        for (const f of flakes) {
          f.y += f.vy * dt;
          f.phase += dt * (0.6 + f.r * 0.12);
          const x = f.x + Math.sin(f.phase) * f.sway;
          if (f.y - f.r > h) Object.assign(f, spawn(w, h, false, f.r > 3 ? 2 : f.r > 1.7 ? 1 : 0));
          ctx.globalAlpha = f.bright;
          if (f.glow) {
            ctx.shadowColor = "rgba(190, 225, 255, 0.9)";
            ctx.shadowBlur = 10;
          }
          ctx.fillStyle = "#eaf4ff";
          ctx.beginPath();
          ctx.arc(x, f.y, f.r, 0, Math.PI * 2);"""
assert old3 in s, "tick"
new3 = """        const w = canvas.clientWidth;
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
          ctx.arc(x, f.y, f.r, 0, Math.PI * 2);"""
s = s.replace(old3, new3, 1)
open(p, "w").write(s)
print("snow ok")
