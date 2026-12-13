/**
 * P125 — COMPLETE ANIMATED BACKGROUND VISUAL OVERHAUL.
 *
 * The P124 library (15 subtle scenes) was removed at the owner's direction:
 * even at 100% layer opacity the art was barely noticeable. This library
 * REPLACES it with 10 dramatically more visible, premium scenes — redesigned
 * composition, not just higher alphas:
 *   • additive ("lighter") luminous layers with saturated color fields,
 *   • bright particle cores + radial-gradient halos,
 *   • multi-layer depth (parallax, fore/back ribbons),
 *   • motion tuned to be unmistakable within 1–2 seconds,
 *   • a luminance-managed vignette so candles/labels/crosshair stay readable
 *     (the vignette darkens the EDGES — where scales sit — and never paints
 *     an opaque overlay on top of the chart; the layer itself is behind the
 *     panes and pointer-events-none, as before).
 *
 * Sourcing & licensing: every scene is ORIGINAL canvas-2D code art in this
 * file — no third-party videos, GIFs, images or fonts, zero network assets.
 *
 * Performance contract (enforced by the renderer in AnimatedBg.tsx):
 *   • only the SELECTED scene ever runs; one canvas, DPR 1, 30fps cap;
 *   • rAF pauses on document.hidden; prefers-reduced-motion renders one
 *     static frame (real art) with the CSS gradient behind it as fallback;
 *   • particle counts stay ≤ ~130, gradients are the glow primitive.
 *
 * Node-safe: no document/window references — the runtime test executes every
 * init/draw in Node with a stub context.
 */
const TAU = Math.PI * 2;
/** deterministic per-scene rng (mulberry32) — stable art across resizes */
function rng(seed) {
    let a = seed >>> 0;
    return () => {
        a |= 0;
        a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
function defineScene(s) {
    return s;
}
/** paint the scene's static gradient (canvas-less fallback) */
export function paintStaticGradient(ctx, colors, w, h) {
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, colors[0]);
    g.addColorStop(0.55, colors[1]);
    g.addColorStop(1, colors[2]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
}
/** edge-darkening vignette — keeps scales/labels readable without covering the chart */
function vignette(ctx, w, h, strength) {
    ctx.save();
    ctx.globalCompositeOperation = "source-over";
    const g = ctx.createRadialGradient(w / 2, h * 0.46, Math.min(w, h) * 0.34, w / 2, h * 0.5, Math.max(w, h) * 0.78);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(1, `rgba(1,2,6,${strength.toFixed(2)})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
}
/** one bright glowing particle: cheap solid core + one radial halo */
function glow(ctx, x, y, r, rgb, alpha) {
    const halo = ctx.createRadialGradient(x, y, 0, x, y, r);
    halo.addColorStop(0, `rgba(${rgb},${(alpha * 0.85).toFixed(3)})`);
    halo.addColorStop(0.4, `rgba(${rgb},${(alpha * 0.3).toFixed(3)})`);
    halo.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = halo;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
    ctx.fillStyle = `rgba(255,255,255,${(alpha * 0.9).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(x, y, Math.max(0.8, r * 0.16), 0, TAU);
    ctx.fill();
}
// 1 — COSMIC NEBULA: deep blue/purple clouds, bright glowing stars, dust layers
export const cosmicNebula = defineScene({
    id: "anim:cosmic-nebula", label: "Cosmic Nebula",
    colors: ["#050814", "#101c44", "#2a1a5e"],
    init(w, h) {
        const r = rng(202);
        const stars = Array.from({ length: 130 }, () => ({
            x: r() * w, y: r() * h, r: 0.6 + r() * 1.6, layer: Math.floor(r() * 3),
            tw: r() * TAU, big: r() < 0.08,
        }));
        const clouds = [
            { fx: 0.26, fy: 0.32, rr: 0.5, rgb: "60,90,255", drift: 7, ph: 0 },
            { fx: 0.68, fy: 0.3, rr: 0.44, rgb: "150,70,255", drift: 9, ph: 2.1 },
            { fx: 0.5, fy: 0.68, rr: 0.52, rgb: "40,60,210", drift: 6, ph: 4.2 },
            { fx: 0.85, fy: 0.72, rr: 0.36, rgb: "120,50,230", drift: 8, ph: 1.3 },
        ];
        const dust = Array.from({ length: 46 }, () => ({ x: r() * w, y: r() * h, s: 0.6 + r() * 1.3, sp: 5 + r() * 11, ph: r() * TAU }));
        return { stars, clouds, dust };
    },
    draw(ctx, st, w, h, t) {
        const { stars, clouds, dust } = st;
        const base = ctx.createLinearGradient(0, 0, w * 0.4, h);
        base.addColorStop(0, "#050814");
        base.addColorStop(0.6, "#0b1230");
        base.addColorStop(1, "#131a44");
        ctx.fillStyle = base;
        ctx.fillRect(0, 0, w, h);
        // luminous color clouds (additive)
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        for (const c of clouds) {
            const cx = (c.fx + 0.03 * Math.sin(t * 0.14 + c.ph)) * w;
            const cy = (c.fy + 0.025 * Math.cos(t * 0.11 + c.ph)) * h;
            const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, c.rr * Math.max(w, h));
            g.addColorStop(0, `rgba(${c.rgb},0.34)`);
            g.addColorStop(0.55, `rgba(${c.rgb},0.14)`);
            g.addColorStop(1, `rgba(${c.rgb},0)`);
            ctx.fillStyle = g;
            ctx.fillRect(0, 0, w, h);
        }
        // drifting dust
        for (const p of dust) {
            const y = (p.y - t * p.sp + h) % h;
            const a = 0.3 + 0.3 * (0.5 + 0.5 * Math.sin(t * 1.6 + p.ph));
            ctx.fillStyle = `rgba(190,205,255,${a.toFixed(3)})`;
            ctx.beginPath();
            ctx.arc((p.x + Math.sin(t * 0.5 + p.ph) * 10 + w) % w, y, p.s, 0, TAU);
            ctx.fill();
        }
        // stars with parallax + glow on the bright ones
        for (const s of stars) {
            const speed = [4, 9, 16][s.layer];
            const x = (((s.x - t * speed) % w) + w) % w;
            const a = 0.45 + 0.4 * (0.5 + 0.5 * Math.sin(t * 2 + s.tw));
            if (s.big) {
                glow(ctx, x, s.y, 10 + 4 * Math.sin(t * 1.2 + s.tw), "170,190,255", Math.min(1, a + 0.15));
                const flare = 14 + 5 * Math.sin(t * 1.2 + s.tw);
                const lg = ctx.createLinearGradient(x - flare, s.y, x + flare, s.y);
                lg.addColorStop(0, "rgba(190,210,255,0)");
                lg.addColorStop(0.5, `rgba(220,235,255,${(a * 0.8).toFixed(3)})`);
                lg.addColorStop(1, "rgba(190,210,255,0)");
                ctx.fillStyle = lg;
                ctx.fillRect(x - flare, s.y - 0.7, flare * 2, 1.4);
            }
            else {
                ctx.fillStyle = `rgba(215,228,255,${a.toFixed(3)})`;
                ctx.beginPath();
                ctx.arc(x, s.y, s.r, 0, TAU);
                ctx.fill();
            }
        }
        ctx.restore();
        vignette(ctx, w, h, 0.42);
    },
});
// 2 — ELECTRIC AURORA: bright cyan/blue/purple ribbons with traveling highlights
export const electricAurora = defineScene({
    id: "anim:electric-aurora", label: "Electric Aurora",
    colors: ["#030a18", "#083048", "#123a7a"],
    init() { return {}; },
    draw(ctx, _st, w, h, t) {
        const base = ctx.createLinearGradient(0, 0, 0, h);
        base.addColorStop(0, "#020814");
        base.addColorStop(0.7, "#071a34");
        base.addColorStop(1, "#0a2440");
        ctx.fillStyle = base;
        ctx.fillRect(0, 0, w, h);
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const ribbons = [
            [0.26, 0.14, "110,60,255", "60,120,255"],
            [0.42, 0.18, "40,220,255", "70,150,255"],
            [0.6, 0.15, "60,120,255", "120,230,255"],
            [0.78, 0.12, "150,70,255", "80,200,255"],
        ];
        for (let i = 0; i < ribbons.length; i++) {
            const [fy, amp, rgbA, rgbB] = ribbons[i];
            ctx.beginPath();
            for (let x = 0; x <= w + 6; x += Math.max(6, w / 60)) {
                const y = h * fy
                    + Math.sin(x * 0.007 + t * (0.9 + i * 0.14) + i * 1.9) * h * amp
                    + Math.sin(x * 0.016 - t * 0.7 + i) * h * amp * 0.35;
                if (x === 0)
                    ctx.moveTo(x, y);
                else
                    ctx.lineTo(x, y);
            }
            for (let x = w; x >= 0; x -= Math.max(6, w / 60)) {
                const y = h * fy + h * (0.1 + 0.02 * i)
                    + Math.sin(x * 0.007 + t * (0.9 + i * 0.14) + i * 1.9) * h * amp
                    + Math.sin(x * 0.016 - t * 0.7 + i) * h * amp * 0.35;
                ctx.lineTo(x, y);
            }
            ctx.closePath();
            const g = ctx.createLinearGradient(0, h * (fy - amp), 0, h * (fy + 0.14 + 0.02 * i));
            g.addColorStop(0, `rgba(${rgbA},0.5)`);
            g.addColorStop(0.6, `rgba(${rgbB},0.22)`);
            g.addColorStop(1, `rgba(${rgbB},0)`);
            ctx.fillStyle = g;
            ctx.fill();
            // traveling bright highlight along the ribbon crest
            const hx = ((t * (90 + i * 34)) % (w + 240)) - 120;
            const hy = h * fy + Math.sin(hx * 0.007 + t * (0.9 + i * 0.14) + i * 1.9) * h * amp;
            glow(ctx, hx, hy, 13, rgbA, 0.75);
        }
        ctx.restore();
        vignette(ctx, w, h, 0.4);
    },
});
// 3 — CYBER GRID: neon perspective grid, scrolling rows, energy pulses
export const cyberGrid = defineScene({
    id: "anim:cyber-grid", label: "Cyber Grid",
    colors: ["#04060f", "#0a1230", "#141e56"],
    init(w, h) {
        const r = rng(303);
        return {
            pulses: Array.from({ length: 7 }, () => ({ lane: Math.floor(r() * 13) - 6, ph: r(), sp: 0.28 + r() * 0.3 })),
            motes: Array.from({ length: 26 }, () => ({ x: r() * w, y: r() * h * 0.55, s: 0.7 + r() * 1.4, ph: r() * TAU })),
        };
    },
    draw(ctx, st, w, h, t) {
        const { pulses, motes } = st;
        const base = ctx.createLinearGradient(0, 0, 0, h);
        base.addColorStop(0, "#04060f");
        base.addColorStop(0.62, "#081026");
        base.addColorStop(1, "#0d1638");
        ctx.fillStyle = base;
        ctx.fillRect(0, 0, w, h);
        const horizon = h * 0.58;
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        // horizon glow band
        const hz = ctx.createLinearGradient(0, horizon - 26, 0, horizon + 30);
        hz.addColorStop(0, "rgba(70,120,255,0)");
        hz.addColorStop(0.5, "rgba(90,140,255,0.3)");
        hz.addColorStop(1, "rgba(70,120,255,0)");
        ctx.fillStyle = hz;
        ctx.fillRect(0, horizon - 26, w, 56);
        // perspective verticals (double stroke = neon)
        for (const [lw, alpha, rgb] of [[4, 0.14, "90,140,255"], [1.2, 0.65, "130,180,255"]]) {
            ctx.lineWidth = lw;
            ctx.strokeStyle = `rgba(${rgb},${alpha})`;
            for (let i = -13; i <= 13; i++) {
                ctx.beginPath();
                ctx.moveTo(w * 0.5 + i * w * 0.06, horizon);
                ctx.lineTo(w * 0.5 + i * w * 0.38, h);
                ctx.stroke();
            }
        }
        // scrolling horizontal rows (quad spacing = 3D depth)
        const scroll = (t * 0.22) % 1;
        for (let j = 0; j < 10; j++) {
            const p = ((j / 10 + scroll) % 1);
            const y = horizon + (h - horizon) * p * p;
            const a = 0.12 + 0.6 * p;
            ctx.lineWidth = p > 0.75 ? 2 : 1.2;
            ctx.strokeStyle = `rgba(120,90,255,${a.toFixed(3)})`;
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(w, y);
            ctx.stroke();
        }
        // energy pulses racing down the lanes
        for (const p of pulses) {
            const prog = ((t * p.sp + p.ph) % 1);
            const y = horizon + (h - horizon) * prog * prog;
            const x = w * 0.5 + p.lane * w * 0.06 * (1 + prog * 5.1);
            glow(ctx, x, y, 9 + 6 * prog, "140,190,255", 0.85);
        }
        // floating motes above the horizon
        for (const m of motes) {
            const a = 0.3 + 0.35 * (0.5 + 0.5 * Math.sin(t * 1.8 + m.ph));
            ctx.fillStyle = `rgba(160,200,255,${a.toFixed(3)})`;
            ctx.beginPath();
            ctx.arc((m.x + Math.sin(t * 0.4 + m.ph) * 8 + w) % w, m.y + Math.sin(t * 0.6 + m.ph) * 5, m.s, 0, TAU);
            ctx.fill();
        }
        ctx.restore();
        vignette(ctx, w, h, 0.4);
    },
});
// 4 — LIQUID CHROME: flowing metallic bands with specular highlights
export const liquidChrome = defineScene({
    id: "anim:liquid-chrome", label: "Liquid Chrome",
    colors: ["#070a12", "#121a2e", "#1c2440"],
    init() { return {}; },
    draw(ctx, _st, w, h, t) {
        const base = ctx.createLinearGradient(0, 0, w, h);
        base.addColorStop(0, "#05070d");
        base.addColorStop(0.5, "#0c1222");
        base.addColorStop(1, "#141b30");
        ctx.fillStyle = base;
        ctx.fillRect(0, 0, w, h);
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const bands = [
            [0.24, 0.16, "190,205,235", "90,120,200", 0.5],
            [0.46, 0.2, "110,150,255", "60,80,180", 0.42],
            [0.72, 0.18, "160,110,255", "70,90,200", 0.46],
            [0.92, 0.12, "220,230,255", "120,140,220", 0.34],
        ];
        for (let i = 0; i < bands.length; i++) {
            const [fy, amp, rgbHi, rgbLo, aBase] = bands[i];
            // metal band between two sine surfaces
            ctx.beginPath();
            for (let x = 0; x <= w + 6; x += Math.max(6, w / 70)) {
                const y = h * fy + Math.sin(x * 0.006 + t * (0.55 + i * 0.1) + i * 2.2) * h * amp
                    + Math.sin(x * 0.013 - t * 0.4 - i) * h * amp * 0.3;
                if (x === 0)
                    ctx.moveTo(x, y);
                else
                    ctx.lineTo(x, y);
            }
            for (let x = w; x >= 0; x -= Math.max(6, w / 70)) {
                const y = h * fy + h * (0.05 + 0.015 * i)
                    + Math.sin(x * 0.006 + t * (0.55 + i * 0.1) + i * 2.2 + 0.9) * h * amp
                    + Math.sin(x * 0.013 - t * 0.4 - i) * h * amp * 0.3;
                ctx.lineTo(x, y);
            }
            ctx.closePath();
            const shift = (t * 0.07 + i * 0.25) % 1;
            const g = ctx.createLinearGradient(-w * 0.3 + shift * w * 0.6, fy * h, w * 0.7 + shift * w * 0.6, fy * h);
            g.addColorStop(0, `rgba(${rgbLo},${(aBase * 0.5).toFixed(3)})`);
            g.addColorStop(0.35, `rgba(${rgbHi},${aBase.toFixed(3)})`);
            g.addColorStop(0.5, `rgba(255,255,255,${(aBase * 0.9).toFixed(3)})`);
            g.addColorStop(0.62, `rgba(${rgbHi},${aBase.toFixed(3)})`);
            g.addColorStop(1, `rgba(${rgbLo},${(aBase * 0.4).toFixed(3)})`);
            ctx.fillStyle = g;
            ctx.fill();
            // specular crest line
            ctx.beginPath();
            for (let x = 0; x <= w; x += Math.max(6, w / 70)) {
                const y = h * fy + Math.sin(x * 0.006 + t * (0.55 + i * 0.1) + i * 2.2) * h * amp
                    + Math.sin(x * 0.013 - t * 0.4 - i) * h * amp * 0.3;
                if (x === 0)
                    ctx.moveTo(x, y);
                else
                    ctx.lineTo(x, y);
            }
            ctx.lineWidth = 1.4;
            ctx.strokeStyle = `rgba(240,248,255,${(aBase * 0.75).toFixed(3)})`;
            ctx.stroke();
        }
        ctx.restore();
        vignette(ctx, w, h, 0.44);
    },
});
// 5 — DEEP OCEAN: god-rays, bioluminescent particles, flowing currents
export const deepOcean = defineScene({
    id: "anim:deep-ocean", label: "Deep Ocean",
    colors: ["#020814", "#062a44", "#0a4468"],
    init(w, h) {
        const r = rng(505);
        const rgbs = ["60,220,255", "80,255,200", "90,180,255"];
        return { bio: Array.from({ length: 64 }, () => ({
                x: r() * w, y: r() * h, s: 0.8 + r() * 1.8, sp: 6 + r() * 14, ph: r() * TAU,
                rgb: rgbs[Math.floor(r() * 3)],
            })) };
    },
    draw(ctx, st, w, h, t) {
        const { bio } = st;
        const base = ctx.createLinearGradient(0, 0, 0, h);
        base.addColorStop(0, "#04263e");
        base.addColorStop(0.45, "#041c30");
        base.addColorStop(1, "#020a16");
        ctx.fillStyle = base;
        ctx.fillRect(0, 0, w, h);
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        // god-rays from the surface
        for (let i = 0; i < 5; i++) {
            const sway = Math.sin(t * 0.3 + i * 1.4) * 0.12;
            const x0 = w * (0.12 + i * 0.19) + sway * w;
            ctx.beginPath();
            ctx.moveTo(x0, 0);
            ctx.lineTo(x0 + w * 0.06, 0);
            ctx.lineTo(x0 + w * (0.2 + sway), h);
            ctx.lineTo(x0 + w * (0.06 + sway), h);
            ctx.closePath();
            const g = ctx.createLinearGradient(0, 0, 0, h);
            g.addColorStop(0, "rgba(80,180,255,0.16)");
            g.addColorStop(0.6, "rgba(60,140,220,0.05)");
            g.addColorStop(1, "rgba(0,0,0,0)");
            ctx.fillStyle = g;
            ctx.fill();
        }
        // flowing current ribbons
        for (const [fy, amp, rgb, a] of [[0.4, 0.07, "50,140,255", 0.2], [0.66, 0.09, "40,200,230", 0.16]]) {
            ctx.beginPath();
            for (let x = 0; x <= w; x += Math.max(6, w / 60)) {
                const y = h * fy + Math.sin(x * 0.006 + t * 0.7 + fy * 9) * h * amp + Math.sin(x * 0.015 - t * 0.5) * h * amp * 0.4;
                if (x === 0)
                    ctx.moveTo(x, y);
                else
                    ctx.lineTo(x, y);
            }
            ctx.lineWidth = 26;
            ctx.strokeStyle = `rgba(${rgb},${a})`;
            ctx.stroke();
        }
        // bioluminescent particles (pulse + rise)
        for (const p of bio) {
            const y = (p.y - t * p.sp + h) % h;
            const a = 0.4 + 0.5 * (0.5 + 0.5 * Math.sin(t * 2.1 + p.ph));
            glow(ctx, (p.x + Math.sin(t * 0.4 + p.ph) * 9 + w) % w, y, p.s * 4.2, p.rgb, Math.min(1, a));
        }
        ctx.restore();
        vignette(ctx, w, h, 0.42);
    },
});
// 6 — GOLDEN STORM: black-gold particles, glowing trails with comet heads
export const goldenStorm = defineScene({
    id: "anim:golden-storm", label: "Golden Storm",
    colors: ["#0a0602", "#1c1204", "#33200a"],
    init(w, h) {
        const r = rng(606);
        return {
            ps: Array.from({ length: 90 }, () => ({ x: r() * w, y: r() * h, s: 0.7 + r() * 1.7, sp: 9 + r() * 22, ph: r() * TAU })),
            trails: Array.from({ length: 5 }, () => ({ ph: r() * TAU, sp: 0.24 + r() * 0.3, amp: 0.1 + r() * 0.14 })),
        };
    },
    draw(ctx, st, w, h, t) {
        const { ps, trails } = st;
        const base = ctx.createLinearGradient(0, 0, w, h);
        base.addColorStop(0, "#070401");
        base.addColorStop(0.6, "#150d03");
        base.addColorStop(1, "#241505");
        ctx.fillStyle = base;
        ctx.fillRect(0, 0, w, h);
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        // warm ambient field
        const amb = ctx.createRadialGradient(w * 0.7, h * 0.35, 0, w * 0.7, h * 0.35, Math.max(w, h) * 0.5);
        amb.addColorStop(0, "rgba(255,170,40,0.12)");
        amb.addColorStop(1, "rgba(255,170,40,0)");
        ctx.fillStyle = amb;
        ctx.fillRect(0, 0, w, h);
        // golden energy trails with comet heads
        for (const tr of trails) {
            for (let x = 0; x <= w; x += Math.max(5, w / 90)) {
                const y = h * (0.5 + tr.amp * Math.sin(x * 0.005 + t * tr.sp * 6 + tr.ph))
                    + h * (tr.amp * 0.5) * Math.sin(x * 0.011 - t * tr.sp * 9 + tr.ph * 2);
                const a = 0.1 + 0.16 * (0.5 + 0.5 * Math.sin(x * 0.02 - t * 3 + tr.ph));
                ctx.fillStyle = `rgba(255,200,80,${a.toFixed(3)})`;
                ctx.beginPath();
                ctx.arc(x, y, 1.4, 0, TAU);
                ctx.fill();
            }
            const hx = (t * tr.sp * 2.2) % 1.3 - 0.15;
            const hxp = hx * w;
            const hyp = h * (0.5 + tr.amp * Math.sin(hxp * 0.005 + t * tr.sp * 6 + tr.ph));
            glow(ctx, hxp, hyp, 13, "255,190,60", 0.9);
        }
        // storm particles (gusting upward)
        for (const p of ps) {
            const gust = Math.sin(t * 0.5 + p.ph) * 14;
            const y = (p.y - t * p.sp + h) % h;
            const a = 0.35 + 0.45 * (0.5 + 0.5 * Math.sin(t * 2.4 + p.ph));
            ctx.fillStyle = `rgba(255,205,90,${a.toFixed(3)})`;
            ctx.beginPath();
            ctx.arc((p.x + gust + w) % w, y, p.s, 0, TAU);
            ctx.fill();
        }
        ctx.restore();
        vignette(ctx, w, h, 0.4);
    },
});
// 7 — PLASMA FLOW: purple/magenta streams, glow arcs, electric flicker
export const plasmaFlow = defineScene({
    id: "anim:plasma-flow", label: "Plasma Flow",
    colors: ["#0a0316", "#1e0836", "#36104e"],
    init() { return {}; },
    draw(ctx, _st, w, h, t) {
        const base = ctx.createLinearGradient(0, 0, w, h);
        base.addColorStop(0, "#070211");
        base.addColorStop(0.55, "#150726");
        base.addColorStop(1, "#220a3a");
        ctx.fillStyle = base;
        ctx.fillRect(0, 0, w, h);
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const flick = 0.75 + 0.25 * Math.sin(t * 7.3) * Math.sin(t * 3.1);
        for (let i = 0; i < 4; i++) {
            const fy = 0.28 + i * 0.16;
            const amp = h * (0.1 + 0.025 * i);
            // wide soft stream + bright core line
            for (const [lw, rgb, a] of [[30, "150,60,255", 0.1], [10, "210,80,255", 0.3], [2.6, "255,140,255", 0.75]]) {
                ctx.beginPath();
                for (let x = 0; x <= w; x += Math.max(6, w / 60)) {
                    const y = h * fy
                        + Math.sin(x * 0.006 + t * (1.0 + i * 0.18) + i * 2.3) * amp
                        + Math.sin(x * 0.017 - t * 0.9 + i) * amp * 0.4;
                    if (x === 0)
                        ctx.moveTo(x, y);
                    else
                        ctx.lineTo(x, y);
                }
                ctx.lineWidth = lw;
                ctx.strokeStyle = `rgba(${rgb},${(a * flick).toFixed(3)})`;
                ctx.stroke();
            }
            // glow bead traveling the stream
            const bx = ((t * (110 + i * 40)) % (w + 200)) - 100;
            const by = h * fy + Math.sin(bx * 0.006 + t * (1.0 + i * 0.18) + i * 2.3) * amp
                + Math.sin(bx * 0.017 - t * 0.9 + i) * amp * 0.4;
            glow(ctx, bx, by, 14, "230,110,255", 0.85 * flick);
        }
        // energy arcs
        for (const [rr, sp, off] of [[0.24, 0.6, 1.1], [0.38, -0.42, 3.6]]) {
            ctx.beginPath();
            ctx.arc(w * 0.5, h * 0.5, Math.min(w, h) * rr, t * sp + off, t * sp + off + 1.9);
            ctx.lineWidth = 2;
            ctx.strokeStyle = `rgba(255,120,240,${(0.5 * flick).toFixed(3)})`;
            ctx.stroke();
            const ex = w * 0.5 + Math.cos(t * sp + off + 1.9) * Math.min(w, h) * rr;
            const ey = h * 0.5 + Math.sin(t * sp + off + 1.9) * Math.min(w, h) * rr;
            glow(ctx, ex, ey, 10, "255,120,240", 0.8 * flick);
        }
        ctx.restore();
        vignette(ctx, w, h, 0.42);
    },
});
// 8 — SOLAR FLARE: fiery disc, plasma loops, rising embers
export const solarFlare = defineScene({
    id: "anim:solar-flare", label: "Solar Flare",
    colors: ["#120402", "#330a04", "#5e1a06"],
    init(w, h) {
        const r = rng(808);
        return {
            embers: Array.from({ length: 70 }, () => ({ x: r() * w, y: r() * h, s: 0.7 + r() * 1.6, sp: 10 + r() * 24, ph: r() * TAU })),
            loops: Array.from({ length: 6 }, (_, i) => ({ r: 0.1 + r() * 0.16, ph: r() * 1.4 + i, tilt: (r() - 0.5) * 0.9 })),
        };
    },
    draw(ctx, st, w, h, t) {
        const { embers, loops } = st;
        const base = ctx.createLinearGradient(0, 0, 0, h);
        base.addColorStop(0, "#0d0302");
        base.addColorStop(0.55, "#1c0603");
        base.addColorStop(1, "#2e0a04");
        ctx.fillStyle = base;
        ctx.fillRect(0, 0, w, h);
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        // the star: huge pulsing disc glow at the bottom
        const pulse = 0.5 + 0.5 * Math.sin(t * 1.1);
        const cx = w * 0.5, cy = h * (1.12 + 0.01 * Math.sin(t * 0.8));
        const disc = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.min(w, h) * (0.66 + 0.05 * pulse));
        disc.addColorStop(0, "rgba(255,200,90,0.75)");
        disc.addColorStop(0.28, "rgba(255,130,40,0.42)");
        disc.addColorStop(0.6, "rgba(230,70,20,0.2)");
        disc.addColorStop(1, "rgba(180,40,10,0)");
        ctx.fillStyle = disc;
        ctx.fillRect(0, 0, w, h);
        // plasma loops arching off the limb
        for (const lp of loops) {
            const flick = 0.55 + 0.45 * Math.sin(t * 2.6 + lp.ph * 5);
            ctx.beginPath();
            ctx.ellipse(cx + lp.tilt * w * 0.28, h * 0.94, Math.min(w, h) * lp.r * 0.55, Math.min(w, h) * lp.r * (1.05 + 0.1 * Math.sin(t * 1.3 + lp.ph)), lp.tilt, Math.PI, TAU);
            ctx.lineWidth = 2.2;
            ctx.strokeStyle = `rgba(255,${140 + 60 * flick | 0},60,${(0.5 * flick).toFixed(3)})`;
            ctx.stroke();
        }
        // rising embers
        for (const p of embers) {
            const y = (p.y - t * p.sp + h) % h;
            const a = 0.35 + 0.5 * (0.5 + 0.5 * Math.sin(t * 2.8 + p.ph));
            const rgb = a > 0.6 ? "255,210,120" : "255,140,50";
            glow(ctx, (p.x + Math.sin(t * 0.5 + p.ph) * 10 + w) % w, y, p.s * 3.4, rgb, Math.min(1, a));
        }
        ctx.restore();
        vignette(ctx, w, h, 0.4);
    },
});
// 9 — HOLOGRAPHIC WAVE: cyan oscilloscope ridge stack + scanlines
export const holographicWave = defineScene({
    id: "anim:holographic-wave", label: "Holographic Wave",
    colors: ["#020a14", "#05243c", "#0a3a5e"],
    init(w, h) {
        const r = rng(909);
        return {
            bumps: Array.from({ length: 5 }, () => ({ ph: r(), sp: 0.16 + r() * 0.22, w: 0.1 + r() * 0.12 })),
            bits: Array.from({ length: 40 }, () => ({ x: r() * w, y: r() * h, ph: r() * TAU })),
        };
    },
    draw(ctx, st, w, h, t) {
        const { bumps, bits } = st;
        const base = ctx.createLinearGradient(0, 0, 0, h);
        base.addColorStop(0, "#020812");
        base.addColorStop(0.6, "#04182c");
        base.addColorStop(1, "#072a44");
        ctx.fillStyle = base;
        ctx.fillRect(0, 0, w, h);
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        // faint hologram scanlines
        ctx.fillStyle = "rgba(90,200,255,0.06)";
        for (let y = 0; y < h; y += 6)
            ctx.fillRect(0, y, w, 1);
        // purple back-ridge layer
        for (let i = 0; i < 3; i++) {
            ctx.beginPath();
            for (let x = 0; x <= w; x += Math.max(6, w / 80)) {
                const y = h * (0.3 + i * 0.06) + Math.sin(x * 0.008 - t * 0.7 + i * 2) * h * 0.05
                    + Math.sin(x * 0.02 + t) * h * 0.012;
                if (x === 0)
                    ctx.moveTo(x, y);
                else
                    ctx.lineTo(x, y);
            }
            ctx.lineWidth = 1.4;
            ctx.strokeStyle = "rgba(150,80,255,0.4)";
            ctx.stroke();
        }
        // bright cyan ridge stack with traveling gaussian bumps
        for (let i = 0; i < 7; i++) {
            const fy = 0.42 + i * 0.062;
            ctx.beginPath();
            for (let x = 0; x <= w; x += Math.max(4, w / 110)) {
                let dy = Math.sin(x * 0.01 + t * (0.8 + i * 0.06)) * h * 0.012;
                for (const b of bumps) {
                    const bx = ((b.ph + t * b.sp) % 1.3 - 0.15) * w;
                    const d = (x - bx) / (b.w * w);
                    dy += Math.exp(-d * d) * h * (0.1 - i * 0.009) * (0.7 + 0.3 * Math.sin(t * 2 + i));
                }
                const y = h * fy + dy;
                if (x === 0)
                    ctx.moveTo(x, y);
                else
                    ctx.lineTo(x, y);
            }
            ctx.lineWidth = 3.4;
            ctx.strokeStyle = "rgba(40,190,255,0.16)";
            ctx.stroke();
            ctx.lineWidth = 1.3;
            ctx.strokeStyle = `rgba(120,235,255,${(0.75 - i * 0.05).toFixed(3)})`;
            ctx.stroke();
        }
        // data motes
        for (const b of bits) {
            const a = 0.3 + 0.4 * (0.5 + 0.5 * Math.sin(t * 2.4 + b.ph));
            ctx.fillStyle = `rgba(130,220,255,${a.toFixed(3)})`;
            ctx.fillRect((b.x + Math.sin(t * 0.6 + b.ph) * 6 + w) % w, (b.y + t * 8) % h, 1.6, 4);
        }
        ctx.restore();
        vignette(ctx, w, h, 0.4);
    },
});
// 10 — DARK MATTER: rotating cosmic vortex with glowing infalling dust
export const darkMatter = defineScene({
    id: "anim:dark-matter", label: "Dark Matter",
    colors: ["#050312", "#120a2e", "#1e1352"],
    init(w, h) {
        const r = rng(1010);
        const rgbs = ["150,90,255", "90,120,255", "190,120,255"];
        return {
            dust: Array.from({ length: 110 }, () => ({
                th: r() * TAU, r0: 0.16 + r() * 0.8, sz: 0.5 + r() * 1.5,
                sp: 0.14 + r() * 0.3, rgb: rgbs[Math.floor(r() * 3)],
                fall: 0.004 + r() * 0.012,
            })),
            // dense jittered arm seeds — continuous dusty vortex, not dotted rings
            armSeeds: Array.from({ length: 84 }, (_, i) => ({
                f: i / 84, jr: (r() - 0.5) * 0.12, jt: (r() - 0.5) * 0.16, s: 0.7 + r() * 2.1,
            })),
        };
    },
    draw(ctx, st, w, h, t) {
        const { dust, armSeeds } = st;
        const base = ctx.createRadialGradient(w * 0.5, h * 0.5, 0, w * 0.5, h * 0.5, Math.max(w, h) * 0.75);
        base.addColorStop(0, "#0a0620");
        base.addColorStop(0.55, "#070417");
        base.addColorStop(1, "#030210");
        ctx.fillStyle = base;
        ctx.fillRect(0, 0, w, h);
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const cx = w * 0.5, cy = h * 0.5;
        // pulsing core
        const core = 0.5 + 0.5 * Math.sin(t * 1.3);
        const cg = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.min(w, h) * (0.24 + 0.04 * core));
        cg.addColorStop(0, `rgba(230,180,255,${(0.8 + 0.2 * core).toFixed(3)})`);
        cg.addColorStop(0.4, "rgba(150,95,255,0.34)");
        cg.addColorStop(1, "rgba(90,60,220,0)");
        ctx.fillStyle = cg;
        ctx.fillRect(0, 0, w, h);
        // two spiral arms of glowing dust (dense + jittered = continuous vortex)
        for (const arm of [0, Math.PI]) {
            for (const q of armSeeds) {
                const f = q.f;
                const th = arm + f * 4.9 + q.jt + t * (0.34 - f * 0.12);
                const rr = (0.1 + f * 0.62 + q.jr * f) * Math.min(w, h) * (1 + 0.05 * Math.sin(t * 0.8 + f * 5));
                const a = (1 - f) * 0.55 + 0.2;
                const px = cx + Math.cos(th) * rr * 1.25, py = cy + Math.sin(th) * rr * 0.72;
                if (f < 0.3)
                    glow(ctx, px, py, 7 + f * 9, "165,115,255", a * 0.8);
                ctx.fillStyle = `rgba(${185 + Math.floor(q.s * 14)},${125 + Math.floor(q.s * 8)},255,${a.toFixed(3)})`;
                ctx.beginPath();
                ctx.arc(px, py, q.s * (0.7 + f * 0.9), 0, TAU);
                ctx.fill();
            }
        }
        // infalling dust particles (spiral inward, respawn at the rim)
        for (const p of dust) {
            const prog = ((t * p.fall + p.r0) % 1);
            const rr = (1.05 - prog * 0.95) * Math.min(w, h) * 0.72;
            const th = p.th + t * p.sp + prog * 4.5;
            const a = 0.25 + 0.5 * (0.5 + 0.5 * Math.sin(t * 2 + p.th * 3));
            glow(ctx, cx + Math.cos(th) * rr * 1.2, cy + Math.sin(th) * rr * 0.72, p.sz * 3.4, p.rgb, Math.min(1, a * 1.25) * (1 - prog * 0.5));
        }
        ctx.restore();
        vignette(ctx, w, h, 0.42);
    },
});
/** THE LIBRARY (P125) — order matches the phase brief. */
export const ANIMATED_BGS = [
    cosmicNebula, electricAurora, cyberGrid, liquidChrome, deepOcean,
    goldenStorm, plasmaFlow, solarFlare, holographicWave, darkMatter,
];
export const ANIMATED_BG_PREFIX = "anim:";
export const ANIMATED_BG_IDS = new Set(ANIMATED_BGS.map((s) => s.id));
export const DEFAULT_ANIMATED_BG = "anim:cosmic-nebula";
export function isAnimatedBg(id) {
    return typeof id === "string" && id.startsWith(ANIMATED_BG_PREFIX);
}
/** valid scene id passes through; RETIRED/unknown anim:* maps to Cosmic Nebula */
export function normalizeAnimatedBgId(id) {
    if (!id || !id.startsWith(ANIMATED_BG_PREFIX))
        return id || "";
    return ANIMATED_BG_IDS.has(id) ? id : DEFAULT_ANIMATED_BG;
}
export function getAnimatedBg(id) {
    return ANIMATED_BGS.find((s) => s.id === id) ?? null;
}
