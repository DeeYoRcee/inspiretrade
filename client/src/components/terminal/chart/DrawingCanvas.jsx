/**
 * DrawingCanvas — transparent interaction + render layer above the main pane.
 *
 * Owns: drawing tools (trend/hline/vline/rect/ray/fib×2/channel/text),
 * selection with endpoint handles, move/resize drags, in-place SL/TP dragging,
 * context-menu requests and delete/escape keys.
 *
 * The canvas NEVER blocks chart pan/zoom: pointer-events are none, all
 * handlers run in the CAPTURE phase on the parent and only stop propagation
 * when they actually consume a gesture (active tool, hit drawing, trade line).
 * PHASE 94 touch: a touch gate additionally captures the chart library's
 * touch events while a drawing gesture / armed tool / two-finger pinch-pan
 * is live; empty-space touches stay native (pan, pinch, long-tap crosshair).
 * Anchors are market coordinates (time/price) via the parent-provided
 * converter, so drawings survive timeframe switches and prepended history.
 */
import { useEffect, useImperativeHandle, useRef, useState, useSyncExternalStore, forwardRef } from "react";
import { isVisibleTool, subscribeToolVisibility, getToolVisibilitySnapshot } from "@/lib/drawing-visibility";
import { coarsePointer } from "@/hooks/use-coarse-pointer";
import { hitTest, makeDrawing, renderDrawing, setupCanvas, regressionLine, rectHandlePoints, rectHandleApply, TEXT_TOOLS, CLICK_COLLECT_TOOLS, TOOL_POINT_COUNT, drawHandle, magnetSnapPrice, magnetSnapNear, magnetSnapTime, MAGNET_PX, snapToTick, clampPositionPrice, createPositionFromGesture, fmtPositionPrice, isPositionTool, positionAnchors } from "@/lib/drawings";
export const DrawingCanvas = forwardRef(({ converterRef, attachRef, drawings, onChange, activeTool, onToolCommitted, selectedId, onSelect, onDelete, onDeleteMany, onEdit, onContextMenu, tradeLines, onTradeLineMove, onTradeLineClick, onTradeLineDragEnd, tfSeconds = 0, digits = 2, locked = false, hiddenAll = false, getBars, cursorFallback = "default", selectedIds, onSelectIds, toolDefaults, magnet = false, magnetMode, renderEnv, onTwoFingerGesture, }, ref) => {
    const renderEnvRef = useRef(renderEnv);
    renderEnvRef.current = renderEnv;
    const canvasRef = useRef(null);
    const hostRef = useRef(null);
    /** pointer target: the chart-area wrapper (host itself is pointer-events:none) */
    const attachEl = () => attachRef.current ?? hostRef.current;
    // mutable interaction state (kept OUT of React state — zero re-renders on drag)
    const dragRef = useRef(null);
    const hoverRef = useRef(null);
    const mouseRef = useRef(null);
    const toolRef = useRef(activeTool);
    toolRef.current = activeTool;
    // ---- PHASE 94 — touch gesture state ---------------------------------------
    /** touch pointers down on the pane NOT consumed by a drawing gesture
     *  (pointerId → last pane-space point) — single finger pan stays native
     *  (lightweight-charts); a second finger turns the pair into pinch/pan. */
    const panTouchesRef = useRef(new Map());
    /** live two-finger gesture (ids + incremental measurement state) */
    const twoFingerRef = useRef(null);
    /** last touch activity — long-press on touch also fires `contextmenu`,
     *  which must never open the drawing menu under an active finger */
    const lastTouchAtRef = useRef(0);
    /** hit radius scale: ×2 for fingers, desktop stays 1 (hit-testing only —
     *  rendered handle size is unchanged) */
    const hitScale = () => (coarsePointer() ? 2 : 1);
    // Phase 37 §7 — while a drawing tool is armed the browser must not steal
    // touch gestures (page scroll / pinch): disable native touch-action on the
    // capture wrapper. Cursor mode leaves chart pan/zoom fully native.
    useEffect(() => {
        const el = attachRef.current;
        if (el)
            el.style.touchAction = activeTool ? "none" : "";
    }, [activeTool, attachRef]);
    const drawingsRef = useRef(drawings);
    drawingsRef.current = drawings;
    // P64R — per-tool-type visibility (settings "Scales & lines"): re-render
    // (→ redraw via the every-render effect) when the map changes
    const visVersion = useSyncExternalStore(subscribeToolVisibility, getToolVisibilitySnapshot);
    void visVersion; // consumed implicitly: the value change drives re-render
    const visibleDrawings = () => drawingsRef.current.filter((d) => isVisibleTool(d.type));
    /** P46 §2 — 0=off · 1=normal · 2=strong (legacy boolean prop maps true→1) */
    const magnetModeRef = useRef(0);
    magnetModeRef.current = (magnetMode ?? (magnet ? 1 : 0));
    /** P46 §2.5 — last snap location for the visual feedback ring (post-clip) */
    const snapFlashRef = useRef(null);
    /** P66 §10 — THIS chart's clickable trade-line chips (per-instance) */
    const chipRectsRef = useRef([]);
    const getBarsRef = useRef(getBars);
    getBarsRef.current = getBars;
    /** Phase 27 §7: inline text editor draft (replaces window.prompt) */
    const [textDraft, setTextDraft] = useState(null);
    const tradeRef = useRef(tradeLines);
    tradeRef.current = tradeLines;
    const selectedRef = useRef(selectedId);
    selectedRef.current = selectedId;
    const tfRef = useRef(tfSeconds);
    tfRef.current = tfSeconds;
    const digitsRef = useRef(digits);
    digitsRef.current = digits;
    const lockedRef = useRef(locked);
    lockedRef.current = locked;
    const hiddenAllRef = useRef(hiddenAll);
    hiddenAllRef.current = hiddenAll;
    const cursorFallbackRef = useRef(cursorFallback);
    cursorFallbackRef.current = cursorFallback;
    // Callback props live in a ref: the capture-phase listeners below attach
    // ONCE at mount and would otherwise freeze the FIRST render's closures —
    // the classic stale-callback bug (a uid resolving after mount kept every
    // pointer-driven commit uid-less, silently skipping persistence).
    const cbRef = useRef({ onChange, onSelect, onSelectIds, onToolCommitted, onDelete, onDeleteMany, onEdit, onContextMenu, onTradeLineMove, onTradeLineClick, onTradeLineDragEnd, onTwoFingerGesture });
    cbRef.current = { onChange, onSelect, onSelectIds, onToolCommitted, onDelete, onDeleteMany, onEdit, onContextMenu, onTradeLineMove, onTradeLineClick, onTradeLineDragEnd, onTwoFingerGesture };
    const multiIdsRef = useRef(selectedIds ?? []);
    multiIdsRef.current = selectedIds?.length ? selectedIds : (selectedId ? [selectedId] : []);
    /** group-move snapshots (id → original points) captured at drag start */
    const groupOrigRef = useRef(null);
    const toolDefaultsRef = useRef(toolDefaults);
    toolDefaultsRef.current = toolDefaults;
    /** Phase 27 §7 — magnet: a NEW anchor snaps to the containing bar's open
     * time and to the nearest bar OHLC within a 12px radius (TradingView
     * magnet). Creation-time only — dragging existing drawings never snaps,
     * so the user can always place a drawing exactly where they want it. */
    // ---- P38 §5 — Shift angle-snap (TradingView behavior) -------------------
    // Shift locks the line's final leg to 45° steps measured in SCREEN pixels,
    // so horizontal / vertical / diagonal lines are one gesture at any zoom.
    // P114 (owner): the straight-line family grew — hray / arrow / channel /
    // hchannel / dchannel / rect snap like trend too ("trendlina yoki shunga
    // oxshagan linyalani tekkis chizish").
    const ANGLE_SNAP_TOOLS = new Set(["trend", "ray", "extended", "info-line", "trend-angle", "hray", "arrow", "channel", "hchannel", "dchannel", "rect"]);
    // P114 (owner) — SHIFT RELEASE RACE: the commit handlers used to re-read
    // e.shiftKey from the pointerup event alone, but users routinely release
    // Shift a split-second BEFORE the mouse button — the preview showed a
    // perfectly straight line (shiftRef, fed by pointermove) and then the
    // COMMITTED line came out crooked ("hozir ishlamayapti"). Both commit
    // sites now honor shiftRef || e.shiftKey, so the line commits exactly as
    // the preview looked.
    const shiftHeldNow = (e) => !!(e.shiftKey || shiftRef.current);
    const shiftRef = useRef(false);
    const snapLegScreen = (anchor, cur, shift, tool) => {
        if (!shift || !ANGLE_SNAP_TOOLS.has(tool))
            return cur;
        const dx = cur.x - anchor.x, dy = cur.y - anchor.y;
        if (!dx && !dy)
            return cur;
        const step = Math.PI / 4;
        const ang = Math.round(Math.atan2(dy, dx) / step) * step;
        const len = Math.hypot(dx, dy);
        return { x: anchor.x + Math.cos(ang) * len, y: anchor.y + Math.sin(ang) * len };
    };
    /** market-coordinate wrapper: convert both ends to screen, snap, convert back */
    const snapLegMarket = (anchor, cur, shift, tool) => {
        if (!shift || !ANGLE_SNAP_TOOLS.has(tool))
            return cur;
        const conv = converterRef.current;
        if (!conv)
            return cur;
        const ax = conv.x(anchor.time), ay = conv.y(anchor.price);
        const cx = conv.x(cur.time), cy = conv.y(cur.price);
        if (ax == null || ay == null || cx == null || cy == null)
            return cur;
        const s = snapLegScreen({ x: ax, y: ay }, { x: cx, y: cy }, true, tool);
        const t = conv.time(s.x), pr = conv.price(s.y);
        if (t == null || pr == null)
            return cur;
        return { time: t, price: pr };
    };
    /** P46 §2.3 — the bar containing a time (binary search over the REAL
     * series): snapping only ever lands on actual OHLC values of existing
     * candles — never on empty space or fabricated data. */
    const barAtTime = (t) => {
        const bars = getBarsRef.current?.() ?? [];
        if (!bars.length)
            return null;
        let lo = 0, hi = bars.length - 1;
        while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if (bars[mid].time < t)
                lo = mid + 1;
            else
                hi = mid;
        }
        return bars[lo] ?? null;
    };
    /** P46 §2.2 — proximity threshold: normal 12px, strong 36px (screen px, so
     * it behaves consistently at any zoom / device pixel ratio) */
    const magnetThreshold = () => (magnetModeRef.current === 2 ? MAGNET_PX.strong : MAGNET_PX.normal);
    const snapPoint = (time, price) => {
        if (!magnetModeRef.current)
            return { time, price };
        // neighbour-aware magnet: the containing bar's OHLC first, then its two
        // neighbours (a wick tip of the adjacent column still attracts); when a
        // neighbour wins, the time follows it — anchor and bar stay a pair
        const snapped = magnetSnapNear(time, price, barAtTime, tfRef.current, (pp) => converterRef.current?.y(pp) ?? null, magnetThreshold());
        if ((snapped.price !== price || snapped.time !== time)) {
            const sx = converterRef.current?.x(snapped.time) ?? null;
            const sy = converterRef.current?.y(snapped.price) ?? null;
            if (sx != null && sy != null)
                snapFlashRef.current = { x: sx, y: sy };
        }
        return snapped;
    };
    /** measure tool summary: Δprice (Δ%) over N bars — computed in MARKET space */
    const measureLabel = (a, b) => {
        const dp = b.price - a.price;
        const pct = a.price ? (dp / a.price) * 100 : 0;
        const bars = tfRef.current > 0 ? Math.max(0, Math.round(Math.abs(b.time - a.time) / tfRef.current)) : null;
        const sign = dp >= 0 ? "+" : "−";
        const parts = [`${sign}${Math.abs(dp).toFixed(digitsRef.current)} (${sign}${Math.abs(pct).toFixed(2)}%)`];
        if (bars != null)
            parts.push(`${bars} bars`);
        return parts.join(" · ");
    };
    const redraw = () => {
        const canvas = canvasRef.current;
        const conv = converterRef.current;
        if (!canvas || !conv)
            return;
        const ctx = setupCanvas(canvas);
        if (!ctx)
            return;
        const W = conv.paneW;
        const H = conv.paneH;
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, W, H);
        ctx.clip();
        // ---- committed drawings ------------------------------------------------
        const toCanvas = (d) => {
            const pts = [];
            const topPrice = conv.price(0);
            for (const p of d.points) {
                const x = conv.x(p.time);
                if (x == null)
                    continue;
                let y = conv.y(p.price);
                if (y == null) {
                    // P40 — clamp off-scale anchors instead of dropping the WHOLE
                    // drawing (one anchor outside the visible price range used to
                    // make the object unrenderable AND unselectable)
                    y = topPrice != null && p.price > topPrice ? 1 : H - 1;
                }
                pts.push({ x, y });
            }
            return pts;
        };
        if (!hiddenAllRef.current) {
            const selSet = new Set(multiIdsRef.current);
            for (const d of drawingsRef.current) {
                if (!isVisibleTool(d.type))
                    continue; // P64R per-tool visibility
                const pts = toCanvas(d);
                // PHASE 62 fix #13: the measure label is computed at RENDER time from
                // the live points — XY-editor/props-bar anchor edits used to leave the
                // stale Δ%/bars text (the label was only refreshed during drags).
                const rendered = d.type === "measure" && d.points.length === 2 && !dragRef.current
                    ? { ...d, text: measureLabel(d.points[0], d.points[1]) }
                    : d;
                if (pts.length)
                    renderDrawing(ctx, rendered, pts, W, H, selSet.has(d.id), renderEnvRef.current);
                // regression: least-squares line over the closes inside the selected span
                if (d.type === "regression" && getBars && d.points.length === 2) {
                    const bars = getBars();
                    const t1 = Math.min(d.points[0].time, d.points[1].time);
                    const t2 = Math.max(d.points[0].time, d.points[1].time);
                    const sample = [];
                    for (const b of bars) {
                        if (b.time < t1 || b.time > t2)
                            continue;
                        const x = conv.x(b.time);
                        const y = conv.y(b.close);
                        if (x != null && y != null)
                            sample.push({ x, y });
                    }
                    const fit = regressionLine(sample);
                    if (fit && sample.length >= 2) {
                        const x0 = sample[0].x;
                        const x1 = sample[sample.length - 1].x;
                        const y0 = fit.m * x0 + fit.b;
                        const y1 = fit.m * x1 + fit.b;
                        ctx.save();
                        ctx.strokeStyle = d.style.color;
                        ctx.lineWidth = d.style.width;
                        ctx.setLineDash(d.style.dash === "dashed" ? [6, 4] : d.style.dash === "dotted" ? [2, 3] : []);
                        ctx.beginPath();
                        ctx.moveTo(x0, y0);
                        ctx.lineTo(x1, y1);
                        ctx.stroke();
                        // Pearson R label
                        const n = sample.length;
                        const mx = sample.reduce((s, q) => s + q.x, 0) / n;
                        const my = sample.reduce((s, q) => s + q.y, 0) / n;
                        let sxy = 0, sxx = 0, syy = 0;
                        for (const q of sample) {
                            sxy += (q.x - mx) * (q.y - my);
                            sxx += (q.x - mx) ** 2;
                            syy += (q.y - my) ** 2;
                        }
                        const r = sxx && syy ? sxy / Math.sqrt(sxx * syy) : 0;
                        ctx.setLineDash([]);
                        ctx.font = `${d.style.fontSize}px ui-sans-serif, system-ui`;
                        ctx.fillStyle = d.style.color;
                        ctx.fillText(`R² ${(r * r).toFixed(3)} · n ${n}`, x1 + 6, y1 - 6);
                        ctx.restore();
                    }
                }
            }
        }
        // ---- in-progress drag preview ------------------------------------------
        const drag = dragRef.current;
        if (drag?.mode === "draw" && drag.drawing) {
            const pts = toCanvas(drag.drawing);
            const m = mouseRef.current;
            const wantPts = TOOL_POINT_COUNT[drag.drawing.type];
            if (isPositionTool(drag.drawing.type) && drag.drawing.points.length === 1 && m) {
                // P46 §1.1 — live 1:R preview: the cursor is the second level and the
                // opposite level mirrors it around entry, so the preview shows the
                // FINAL geometry while the user is still choosing the side
                const e0 = pts[0] ?? m;
                pts.length = 0;
                pts.push(e0, { x: m.x, y: m.y }, { x: m.x, y: Math.max(0, Math.min(H, 2 * e0.y - m.y)) });
            }
            else if (m && pts.length < wantPts) {
                // P66 §3 — the in-flight preview leg snaps to OHLC live (magnet + flash
                // ring), so what the user sees while dragging is EXACTLY what commits
                let mp = m;
                const tNow = conv.time(m.x), prNow = conv.price(m.y);
                if (tNow != null && prNow != null) {
                    const sNow = snapPoint(tNow, prNow);
                    if (sNow.time !== tNow || sNow.price !== prNow) {
                        const sx = conv.x(sNow.time), sy = conv.y(sNow.price);
                        if (sx != null && sy != null)
                            mp = { x: sx, y: sy };
                    }
                }
                // P38 §5 — Shift-locked preview leg
                const last = drag.drawing.points[drag.drawing.points.length - 1];
                const anchor = last ? (() => { const ax = conv.x(last.time); const ay = conv.y(last.price); return ax != null && ay != null ? { x: ax, y: ay } : null; })() : null;
                pts.push(anchor ? snapLegScreen(anchor, mp, shiftRef.current, drag.drawing.type) : mp);
            }
            // P39b — pad the preview to the tool's arity (repeat the last point):
            // 3/4-point tools used to render with a SHORT pts array mid-creation
            // and their renderers threw → the whole page hit the error boundary
            while (pts.length > 0 && pts.length < wantPts) {
                pts.push({ ...pts[pts.length - 1] });
            }
            // measure preview: label from the first committed point → current mouse (market space)
            if (drag.drawing.type === "measure" && drag.drawing.points.length === 1 && m) {
                const t = conv.time(m.x);
                const pr = conv.price(m.y);
                if (t != null && pr != null)
                    drag.drawing.text = measureLabel(drag.drawing.points[0], { time: t, price: pr });
            }
            try {
                renderDrawing(ctx, drag.drawing, pts, W, H, true, renderEnvRef.current);
            }
            catch { /* a bad preview must never take the page down */ }
        }
        else if ((drag?.mode === "move" || drag?.mode === "handle") && drag.drawing) {
            const pts = toCanvas(drag.drawing);
            if (pts.length) {
                // moving/resizing a measure keeps the summary in sync with its anchors
                if (drag.drawing.type === "measure" && drag.drawing.points.length === 2) {
                    drag.drawing.text = measureLabel(drag.drawing.points[0], drag.drawing.points[1]);
                }
                renderDrawing(ctx, drag.drawing, pts, W, H, true, renderEnvRef.current);
                if (drag.mode === "handle" && drag.handle != null) {
                    // P66 — the active dot sits on the SEMANTIC handle (position tools
                    // use the 5 derived anchors, rectangles the 8 derived handles); the
                    // raw pts array has neither — pts[3] used to be undefined and the
                    // drag preview crashed the redraw (width-resize looked impossible)
                    const hp = isPositionTool(drag.drawing.type) && pts.length >= 3
                        ? positionAnchors(pts)[drag.handle]
                        : drag.drawing.type === "rect" && pts.length === 2
                            ? rectHandlePoints(pts)[drag.handle]
                            : pts[drag.handle];
                    if (hp)
                        drawHandle(ctx, hp, true);
                }
            }
        }
        else if (drag?.mode === "trade" && drag.trade) {
            drawTradeLine(ctx, drag.trade.price, drag.trade, conv, true, 0, chipRectsRef.current);
        }
        // ---- hover highlight ----------------------------------------------------
        if (!drag && hoverRef.current) {
            const d = drawingsRef.current.find((x) => x.id === hoverRef.current.id);
            if (d) {
                const pts = toCanvas(d);
                if (pts.length) {
                    ctx.save();
                    ctx.globalAlpha = 0.25;
                    ctx.lineWidth = 6;
                    ctx.strokeStyle = d.style.color;
                    ctx.beginPath();
                    if (d.type === "hline") {
                        ctx.moveTo(0, pts[0].y);
                        ctx.lineTo(W, pts[0].y);
                    }
                    else if (d.type === "vline") {
                        ctx.moveTo(pts[0].x, 0);
                        ctx.lineTo(pts[0].x, H);
                    }
                    else {
                        // P66 §6 — highlight the object's BOUNDING BOX (the old diagonal
                        // pts[0]→last told shapes/fibs nothing about their hit area)
                        const xs = pts.map((q) => q.x), ys = pts.map((q) => q.y);
                        const x0 = Math.min(...xs) - 5, y0 = Math.min(...ys) - 5;
                        const x1 = Math.max(...xs) + 5, y1 = Math.max(...ys) + 5;
                        ctx.moveTo(x0, y0);
                        ctx.lineTo(x1, y0);
                        ctx.lineTo(x1, y1);
                        ctx.lineTo(x0, y1);
                        ctx.closePath();
                    }
                    ctx.stroke();
                    ctx.restore();
                    for (const p of (isPositionTool(d.type) && pts.length >= 3 ? positionAnchors(pts) : pts))
                        drawHandle(ctx, p, false);
                }
            }
        }
        // ---- trade lines (positions) -------------------------------------------
        const chipRects = chipRectsRef.current;
        chipRects.length = 0;
        if (!drag || drag.mode !== "trade") {
            // PHASE 63: chips of overlapping lines stack downward (14px steps) so
            // several positions near the same price never cover each other.
            const stack = new Map();
            const dragged = drag?.mode === "trade" ? drag.trade : null;
            if (dragged)
                drawTradeLine(ctx, dragged.price, dragged, conv, true, 0, chipRects);
            for (const t of tradeRef.current) {
                if (dragged && t.positionId === dragged.positionId && t.kind === dragged.kind)
                    continue;
                const y = conv.y(t.price);
                if (y == null)
                    continue;
                const bucket = Math.round(y / (CHIP_H + 1));
                const n = stack.get(bucket) ?? 0;
                stack.set(bucket, n + 1);
                drawTradeLine(ctx, t.price, t, conv, false, n * (CHIP_H - 3), chipRects);
            }
        }
        ctx.restore();
        // ---- P46 §1.2 — POST-CLIP overlays: TradingView-style price-axis tags
        // for the Entry/Stop/Target levels (drawn on the axis strip right of the
        // pane) + the P46 §2.5 magnet snap-flash ring ----
        const axisW = Math.max(0, canvas.clientWidth - conv.paneW);
        if (axisW > 8) {
            const env = renderEnvRef.current;
            const dEnv = env?.digits ?? digitsRef.current;
            for (const d of drawingsRef.current) {
                if (hiddenAllRef.current)
                    break; // Phase 59: hide-all also hides the axis tags
                if (!isVisibleTool(d.type))
                    continue; // P64R per-tool visibility
                if (!isPositionTool(d.type) || d.hidden || d.points.length < 3)
                    continue;
                const tags = [
                    [d.points[0].price, fmtPositionPrice(d.points[0].price, dEnv), d.style.color],
                    [d.points[1].price, fmtPositionPrice(d.points[1].price, dEnv), d.style.lossColor || "#ef4444"],
                    [d.points[2].price, fmtPositionPrice(d.points[2].price, dEnv), d.style.profitColor || "#22c55e"],
                ];
                ctx.save();
                ctx.setLineDash([]);
                ctx.font = "bold 10px ui-sans-serif, system-ui";
                for (const [pr, text, bg] of tags) {
                    const y = conv.y(pr);
                    if (y == null || y < 0 || y > conv.paneH)
                        continue;
                    const tw = Math.min(axisW, ctx.measureText(text).width + 8);
                    ctx.globalAlpha = 0.95;
                    ctx.fillStyle = bg;
                    ctx.beginPath();
                    if (typeof ctx.roundRect === "function")
                        ctx.roundRect(conv.paneW + 1, Math.round(y - 7), tw, 14, 3);
                    else
                        ctx.rect(conv.paneW + 1, Math.round(y - 7), tw, 14);
                    ctx.fill();
                    ctx.globalAlpha = 1;
                    ctx.fillStyle = "#0b1220";
                    ctx.fillText(text, conv.paneW + 5, Math.round(y - 7) + 10.5);
                }
                ctx.restore();
            }
        }
        const flash = snapFlashRef.current;
        if (flash) {
            ctx.save();
            ctx.setLineDash([]);
            ctx.strokeStyle = "rgba(56,189,248,0.9)";
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.arc(flash.x, flash.y, 7, 0, Math.PI * 2);
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(flash.x, flash.y, 2, 0, Math.PI * 2);
            ctx.fillStyle = "rgba(56,189,248,0.9)";
            ctx.fill();
            ctx.restore();
        }
    };
    useImperativeHandle(ref, () => ({ redraw }));
    // redraw on prop changes + when the converter refreshes (parent schedules too)
    useEffect(() => { redraw(); });
    // ---- pointer plumbing -----------------------------------------------------
    const localXY = (e) => {
        const canvas = canvasRef.current;
        const rect = canvas.getBoundingClientRect();
        return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };
    /** P66 §8 — ONE canvas-point mapper for hit-testing/cursors: off-scale
     * anchors clamp like the renderer does (never ±9999 sentinels poisoning
     * the geometry), so drawings anchored beyond the visible range still
     * select and drag predictably. */
    const canvasPts = (d) => {
        const conv = converterRef.current;
        if (!conv)
            return [];
        const topPrice = conv.price(0);
        return d.points.map((q) => {
            const yRaw = conv.y(q.price);
            const y = yRaw ?? (topPrice != null && q.price > topPrice ? 1 : conv.paneH - 1);
            return { x: conv.x(q.time) ?? -conv.paneW * 0.25, y };
        });
    };
    const cursorFor = (p) => {
        const conv = converterRef.current;
        if (!conv)
            return "default";
        if (toolRef.current)
            return lockedRef.current ? "not-allowed" : "crosshair";
        if (hiddenAllRef.current || lockedRef.current)
            return "default";
        const vis = visibleDrawings();
        const hit = hitTest(p, vis, canvasPts, conv.paneW, conv.paneH, hitScale());
        // Phase 59: feed the hover renderer — this ref was declared but never
        // written, so the hover glow/handle dots never appeared
        const hitId = hit != null ? vis[hit.index]?.id : undefined;
        hoverRef.current = hit != null && hitId ? { id: hitId, handle: hit.handle } : null;
        if (hit?.handle != null) {
            // P66 §6 — directional resize cursors on the semantic handles
            const hd = drawingsRef.current[hit.index];
            if (hd?.type === "rect") {
                if (hit.handle <= 3)
                    return "nwse-resize";
                if (hit.handle <= 5)
                    return "ns-resize";
                return "ew-resize";
            }
            if (hd && isPositionTool(hd.type)) {
                if (hit.handle <= 2)
                    return "ns-resize";
                return "ew-resize";
            }
            return "grab";
        }
        if (hit)
            return "move";
        for (const t of tradeRef.current) {
            if (t.kind === "entry")
                continue;
            const y = conv.y(t.price);
            if (y != null && Math.abs(p.y - y) <= 5)
                return "ns-resize";
        }
        return "default";
    };
    /** pointer capture can throw (inactive/synthetic pointer ids) — never let it break the gesture */
    const captureSafe = (target, pointerId) => {
        try {
            target.setPointerCapture(pointerId);
        }
        catch { /* synthetic or already-released pointer */ }
    };
    /** PHASE 94 — drop a finished/untracked touch finger; ends the pinch/pan
     *  gesture when fewer than two of its fingers remain. */
    const releaseTouch = (e) => {
        if (e.pointerType !== "touch")
            return;
        lastTouchAtRef.current = Date.now();
        const touches = panTouchesRef.current;
        if (!touches.delete(e.pointerId))
            return;
        const tf = twoFingerRef.current;
        if (tf && (!touches.has(tf.ids[0]) || !touches.has(tf.ids[1]) || touches.size < 2)) {
            twoFingerRef.current = null;
            cbRef.current.onTwoFingerGesture?.({ type: "end" });
        }
    };
    /** Phase 27 §7 — commit the pending text annotation from the inline editor */
    const commitTextDrawing = (text) => {
        const drag = dragRef.current;
        const drawing = drag?.mode === "draw" ? drag.drawing : null;
        setTextDraft(null);
        dragRef.current = null;
        if (!drawing)
            return;
        if (text.trim())
            drawing.text = text.trim().slice(0, 200);
        cbRef.current.onChange([...drawingsRef.current, drawing]);
        cbRef.current.onToolCommitted();
        cbRef.current.onSelect(drawing.id);
        redraw();
    };
    const cancelTextDrawing = () => {
        setTextDraft(null);
        dragRef.current = null;
        cbRef.current.onToolCommitted();
        redraw();
    };
    const onPointerDown = (e) => {
        if (e.button !== 0)
            return; // right button → context menu path
        // P78 — multi-pointer guard: a second finger/pen while a drag or drawing
        // gesture is live must NOT overwrite dragRef (pinch during a move made
        // the drawing jump to the new pointer). The gesture owns the pointer.
        if (dragRef.current)
            return;
        const conv = converterRef.current;
        const target = attachEl();
        if (!conv || !target)
            return;
        // P39 — UI overlays that live INSIDE chartAreaRef (props bar, object
        // tree, history panel) are not chart gestures. The old code fell through
        // to the "empty space → deselect" step on their pointerdown, which
        // UNMOUNTED the props bar before its button's click could fire — the
        // toolbar Delete button looked completely dead.
        if (e.target?.closest?.("[data-chart-ui]"))
            return;
        const p = localXY(e);
        if (p.x < 0 || p.y < 0 || p.x > conv.paneW || p.y > conv.paneH)
            return; // price scale etc.
        // 0) PHASE 94 — track unconsumed touch fingers for pinch / two-finger pan.
        //    Runs BEFORE chip/drawing checks: while two fingers are down the pair
        //    becomes a chart gesture (never a tap on whatever is under finger 2),
        //    exactly like TradingView. A drawing drag (dragRef) or an armed tool
        //    keeps the gesture — extra fingers are ignored.
        if (e.pointerType === "touch") {
            lastTouchAtRef.current = Date.now();
            if (!toolRef.current && !dragRef.current) {
                const touches = panTouchesRef.current;
                touches.set(e.pointerId, p);
                if (touches.size === 2) {
                    const [a, b] = [...touches.values()];
                    const ids = [...touches.keys()];
                    twoFingerRef.current = {
                        ids,
                        lastDist: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)),
                        lastMid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
                    };
                }
                if (touches.size >= 2) {
                    // the second finger must not deselect / hit-test / open anything
                    e.stopPropagation();
                    e.preventDefault();
                    redraw();
                    return;
                }
            }
        }
        // 1a) PHASE 63 — label chip hit: opening the panel must work even when
        //     the chip is stacked away from its line or the line is the fixed
        //     entry of a filled position.
        //     P99.3 — an SL/TP chip no longer STEALS the drag: the chip sits on
        //     the line (a ~200px × 20px block over its right end), so grabbing
        //     near the label started a click-only gesture and the line could
        //     never be moved from its most natural grab point. SL/TP chips now
        //     start a REAL drag — release without movement still opens the panel.
        for (const r of chipRectsRef.current) {
            if (p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y - 2 && p.y <= r.y + r.h + 2) {
                const draggableKind = r.t.kind !== "entry" && r.t.kind !== "order-entry";
                dragRef.current = { mode: "trade", trade: { ...r.t }, tradeClickOnly: !draggableKind };
                e.stopPropagation();
                e.preventDefault();
                captureSafe(target, e.pointerId);
                redraw();
                return;
            }
        }
        // 1b) trade-line drag (SL/TP + pending-order entry) — wins over drawings.
        //     P99.3 — grab tolerance was 6px: fine for a mouse, hopeless for a
        //     finger (±20px touch radius). Line-level hits now take the whole
        //     gesture, with a wider band on touch pointers.
        const grabPx = e.pointerType === "touch" ? 16 : 9;
        for (const t of tradeRef.current) {
            if (t.kind === "entry")
                continue; // a filled position's entry is fixed
            const y = conv.y(t.price);
            if (y != null && Math.abs(p.y - y) <= grabPx) {
                dragRef.current = { mode: "trade", trade: { ...t } };
                e.stopPropagation();
                e.preventDefault();
                captureSafe(target, e.pointerId);
                redraw();
                return;
            }
        }
        // 2) drawing tool in progress → add a point / commit
        const tool = toolRef.current;
        if (tool && lockedRef.current)
            return; // LOCK: no new drawings either
        if (tool) {
            const time = conv.time(p.x);
            const price = conv.price(p.y);
            if (time == null || price == null)
                return;
            e.stopPropagation();
            e.preventDefault();
            // capture the pointer for the whole gesture — releasing outside the
            // chart wrapper (over the toolbar/rail) must still deliver pointerup,
            // otherwise the stroke stayed armed and "kept drawing" on re-entry
            captureSafe(target, e.pointerId);
            // (type assertion defeats the early-guard narrowing — a guard above
            // bails when a drag is already active, but a second pointer could
            // theoretically arrive between the guard and this read)
            const drag = dragRef.current;
            // P46 §1.1 — position tools: ONE gesture (press entry → drag → release)
            // or two clicks. The second point's SIDE decides stop vs target; the
            // opposite level mirrors it at 1:R. All levels snap to the instrument
            // tick (renderEnv.tickSize) — TradingView placement semantics.
            if (isPositionTool(tool)) {
                const tick = renderEnvRef.current?.tickSize;
                const snapped = snapPoint(time, price);
                if (drag?.mode === "draw" && drag.drawing && drag.drawing.type === tool && drag.drawing.points.length === 1) {
                    // second gesture (plain click) → derive stop/target + commit
                    const d2 = drag.drawing;
                    d2.points = createPositionFromGesture(tool, d2.points[0], snapped, tick);
                    cbRef.current.onChange([...drawingsRef.current, d2]);
                    dragRef.current = null;
                    snapFlashRef.current = null;
                    cbRef.current.onToolCommitted();
                    cbRef.current.onSelect(d2.id);
                    redraw();
                    return;
                }
                const d = makeDrawing(tool, []);
                const { riskPct: defaultRisk, ...stylePatch } = (toolDefaultsRef.current ?? {});
                d.style = { ...d.style, ...stylePatch };
                if (typeof defaultRisk === "number" && defaultRisk > 0)
                    d.riskPct = defaultRisk;
                d.points = [{ time: snapped.time, price: snapToTick(snapped.price, tick) }];
                dragRef.current = { mode: "draw", drawing: d, positionPress: { x: p.x, y: p.y } };
                redraw();
                return;
            }
            // P78 — reuse the pending drawing ONLY when it belongs to the still
            // armed tool: switching tools mid-creation (keyboard shortcut) used to
            // append the new tool's point to the OLD-type drawing and commit it
            // under the new tool's rules — a corrupted object.
            const drawing = drag?.mode === "draw" && drag.drawing && drag.drawing.type === tool
                ? drag.drawing
                : (() => {
                    const d = makeDrawing(tool, []);
                    d.style = { ...d.style, ...toolDefaultsRef.current };
                    return d;
                })();
            const wanted = TOOL_POINT_COUNT[tool];
            const snapped = snapPoint(time, price);
            const legPt = wanted >= 2 && drawing.points.length === wanted - 1
                ? snapLegMarket(drawing.points[drawing.points.length - 1], snapped, shiftHeldNow(e), tool)
                : snapped;
            drawing.points = [...drawing.points, legPt];
            // click-collected tools (path/polyline) wait for double-click / Enter
            if (CLICK_COLLECT_TOOLS.has(tool)) {
                dragRef.current = { mode: "draw", drawing };
                redraw();
                return;
            }
            if (wanted >= 0 && drawing.points.length >= wanted) {
                // annotation tools ask for their content via an INLINE editor at the
                // anchor (Phase 27 §7 — window.prompt was a browser modal: it froze
                // the whole window and looked nothing like charting software). The
                // pending drawing stays in dragRef; commitTextDrawing finalises it.
                if (TEXT_TOOLS.has(tool)) {
                    dragRef.current = { mode: "draw", drawing };
                    setTextDraft({ drawing, x: p.x, y: p.y });
                    redraw();
                    return;
                }
                if (tool === "measure") {
                    drawing.text = measureLabel(drawing.points[0], drawing.points[1]);
                }
                cbRef.current.onChange([...drawingsRef.current, drawing]);
                dragRef.current = null;
                snapFlashRef.current = null;
                cbRef.current.onToolCommitted();
                cbRef.current.onSelect(drawing.id);
            }
            else {
                dragRef.current = { mode: "draw", drawing };
            }
            redraw();
            return;
        }
        // 3) hit-test drawings → select + begin move/handle
        if (lockedRef.current || hiddenAllRef.current)
            return; // LOCK/HIDE: objects are frozen
        const vis = visibleDrawings();
        const hit = hitTest(p, vis, canvasPts, conv.paneW, conv.paneH, hitScale());
        if (hit) {
            const d = vis[hit.index];
            // Ctrl/Shift-click edits the multi-selection — no drag, no chart pan
            if ((e.ctrlKey || e.metaKey || e.shiftKey) && onSelectIds) {
                const cur = new Set(multiIdsRef.current);
                if (cur.has(d.id))
                    cur.delete(d.id);
                else
                    cur.add(d.id);
                const next = [...cur];
                cbRef.current.onSelectIds?.(next);
                cbRef.current.onSelect(next[next.length - 1] ?? null);
                e.stopPropagation();
                e.preventDefault();
                redraw();
                return;
            }
            cbRef.current.onSelect(d.id);
            // plain click = single selection — collapse a stale Ctrl-multi-selection
            // so the handles and Delete target the object the user sees selected
            if (multiIdsRef.current.length > 1 && !multiIdsRef.current.includes(d.id))
                cbRef.current.onSelectIds?.([]);
            // plain-click on an already-multi-selected object moves the WHOLE group
            const groupMove = multiIdsRef.current.length > 1 && multiIdsRef.current.includes(d.id);
            groupOrigRef.current = groupMove
                ? new Map(multiIdsRef.current.map((id) => {
                    const g = drawingsRef.current.find((x) => x.id === id);
                    return [id, g ? JSON.parse(JSON.stringify(g.points)) : []];
                }))
                : null;
            dragRef.current = {
                mode: hit.handle != null ? "handle" : "move",
                drawingIndex: hit.index,
                handle: hit.handle,
                original: JSON.parse(JSON.stringify(d)),
                startX: p.x,
                startY: p.y,
                moved: false,
            };
            e.stopPropagation();
            e.preventDefault();
            captureSafe(target, e.pointerId);
            redraw();
            return;
        }
        // 4) empty space — deselect (do NOT block chart pan)
        if (selectedRef.current)
            cbRef.current.onSelect(null);
        if (onSelectIds && multiIdsRef.current.length > 1)
            cbRef.current.onSelectIds?.([]);
    };
    const onPointerMove = (e) => {
        const conv = converterRef.current;
        if (!conv)
            return;
        const p = localXY(e);
        mouseRef.current = p;
        shiftRef.current = e.shiftKey;
        // PHASE 94 — two-finger pinch/pan measurement; touch never hover-cursors.
        // A tracked finger that STARTED a drawing drag falls through (dragRef owns
        // it) — only idle pinch/pan fingers take this early-out.
        if (e.pointerType === "touch" && !dragRef.current) {
            lastTouchAtRef.current = Date.now();
            const touches = panTouchesRef.current;
            if (touches.has(e.pointerId)) {
                touches.set(e.pointerId, p);
                const tf = twoFingerRef.current;
                if (tf && (e.pointerId === tf.ids[0] || e.pointerId === tf.ids[1])) {
                    const a = touches.get(tf.ids[0]);
                    const b = touches.get(tf.ids[1]);
                    if (a && b) {
                        const dist = Math.max(1, Math.hypot(b.x - a.x, b.y - a.y));
                        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
                        const scale = dist / Math.max(1, tf.lastDist);
                        const dx = mid.x - tf.lastMid.x;
                        tf.lastDist = dist;
                        tf.lastMid = mid;
                        if (scale !== 1 || dx !== 0)
                            cbRef.current.onTwoFingerGesture?.({ type: "update", scale, midX: mid.x, dx });
                    }
                }
                return; // pinch/pan fingers never hover-cursor
            }
        }
        const drag = dragRef.current;
        const target = attachEl();
        if (!drag) {
            if (e.pointerType === "touch") {
                // PHASE 94 — no hover cursor on touch; keep only the P66 §8 parity
                // redraw (a touch drag on the price scale fires no range event)
                if (e.buttons)
                    scheduleHover();
                return;
            }
            // P66 §8 — dragging the PRICE SCALE (vertical zoom) fires no visible-
            // range event; a pressed pointer coalesces a redraw so drawings never
            // lag behind the scale. rAF-throttled by scheduleHover.
            if (e.buttons)
                scheduleHover();
            const c0 = cursorFor(p); // one hit-test per move (was two full passes)
            const c = c0 === "default" ? cursorFallbackRef.current : c0;
            // PHASE 62 fix #9: the cursor only changes on object ENTER/LEAVE —
            // scheduling a full redraw every frame while the mouse idles over one
            // spot (regression resamples O(bars) at 60fps) was pure waste.
            const cursorChanged = target && target.style.cursor !== c;
            if (cursorChanged) {
                target.style.cursor = c;
                scheduleHover();
            }
            return;
        }
        // Phase 59: only real gestures (move/resize/pan-nudge) consume the event.
        // A multi-point tool ARMED between clicks also uses mode:"draw" — there
        // stopPropagation killed the chart's crosshair/legend until the object
        // committed. In draw mode the pointer press is already consumed, so pan
        // can't start; the crosshair must stay alive like on TradingView.
        if (drag.mode !== "draw")
            e.stopPropagation();
        if (drag.mode === "draw") {
            // brush/highlighter are freehand: append a point every ≥4px of travel (capped at 800)
            if (drag.drawing && toolRef.current && TOOL_POINT_COUNT[toolRef.current] === -1 && toolRef.current === drag.drawing.type) {
                const time = conv.time(p.x);
                const price = conv.price(p.y);
                const pts = drag.drawing.points;
                if (time != null && price != null && pts.length < 800) {
                    const lastPt = pts[pts.length - 1];
                    const lx = lastPt ? conv.x(lastPt.time) : null;
                    const ly = lastPt ? conv.y(lastPt.price) : null;
                    if (lx == null || ly == null || Math.hypot(p.x - lx, p.y - ly) >= 4) {
                        drag.drawing.points = [...pts, { time, price }];
                    }
                }
            }
            scheduleHover(); // PHASE 62 fix #10: rAF-coalesced preview (was 1 redraw per pointermove event)
            return;
        }
        if (drag.mode === "trade" && drag.trade) {
            // PHASE 63: a chip click never drags — tiny jitters keep it a click
            if (drag.tradeClickOnly)
                return;
            const price = conv.price(p.y);
            if (price != null && price > 0) {
                if (price !== drag.trade.price)
                    drag.moved = true;
                drag.trade.price = price;
                redraw();
            }
            return;
        }
        if (drag.mode === "move" && drag.original) {
            const t0 = conv.time(drag.startX ?? p.x);
            const t1 = conv.time(p.x);
            const p0 = conv.price(drag.startY ?? p.y);
            const p1 = conv.price(p.y);
            if (t0 == null || t1 == null || p0 == null || p1 == null)
                return;
            const dt = t1 - t0;
            const dp = p1 - p0;
            drag.drawing = {
                ...drag.original,
                points: drag.original.points.map((q) => ({ time: q.time + dt, price: q.price + dp })),
            };
            drag.moved = true;
            scheduleHover(); // PHASE 62 fix #10: rAF-coalesced (was per-event)
            return;
        }
        if (drag.mode === "handle" && drag.original && drag.handle != null) {
            const time = conv.time(p.x);
            const price = conv.price(p.y);
            if (time == null || price == null)
                return;
            const points = drag.original.points.map((q) => ({ ...q }));
            const tick = renderEnvRef.current?.tickSize;
            const snapPx = magnetModeRef.current ? magnetThreshold() : 0;
            /** P46 §2.5 — flash ring at the snapped location (post-clip overlay) */
            const flashAt = (t2, pr2) => {
                const sx = conv.x(t2), sy = conv.y(pr2);
                if (sx != null && sy != null)
                    snapFlashRef.current = { x: sx, y: sy };
            };
            // P46 §2.4/§2.6 — magnet applies ONLY to the anchor being dragged
            // (never to panning, the crosshair path, or the other anchors);
            // hline/vline snap their meaningful axis.
            if (drag.original.type === "hline" || drag.original.type === "text") {
                let pr2 = price;
                if (snapPx) {
                    const s = magnetSnapPrice(price, barAtTime(points[drag.handle].time), (pp) => conv.y(pp) ?? null, snapPx);
                    if (s !== price) {
                        pr2 = s;
                        flashAt(points[drag.handle].time, s);
                    }
                }
                points[drag.handle] = { ...points[drag.handle], price: pr2 };
            }
            else if (drag.original.type === "vline") {
                let t2 = time;
                if (snapPx) {
                    const st = magnetSnapTime(time, tfRef.current);
                    if (st !== time) {
                        t2 = st;
                        flashAt(st, points[drag.handle].price);
                    }
                }
                points[drag.handle] = { ...points[drag.handle], time: t2 };
            }
            else if (isPositionTool(drag.original.type) && drag.original.points.length >= 3) {
                const posType = drag.original.type;
                // P41/P46 — position semantics: handles 0-2 move their LEVEL vertically
                // only (never the band, never each other); 3/4 drag the band edges
                // horizontally (right edge carries target.time with it)
                if (drag.handle <= 2) {
                    // P46 §1.1 — OHLC magnet (price axis) → tick rounding → the level
                    // can never drag its way through entry (directional integrity)
                    const entryPrice = drag.original.points[0].price;
                    let pr2 = price;
                    if (snapPx) {
                        const s = magnetSnapPrice(price, barAtTime(points[drag.handle].time), (pp) => conv.y(pp) ?? null, snapPx);
                        if (s !== price) {
                            pr2 = s;
                            flashAt(points[drag.handle].time, s);
                        }
                    }
                    pr2 = snapToTick(clampPositionPrice(posType, drag.handle, entryPrice, pr2, tick), tick);
                    points[drag.handle] = { ...points[drag.handle], price: pr2 };
                }
                else if (drag.handle === 3) {
                    let t2 = time;
                    if (snapPx) {
                        const st = magnetSnapTime(time, tfRef.current);
                        if (st !== time) {
                            t2 = st;
                            flashAt(st, points[0].price);
                        }
                    }
                    points[0] = { ...points[0], time: t2 };
                }
                else {
                    let t2 = time;
                    if (snapPx) {
                        const st = magnetSnapTime(time, tfRef.current);
                        if (st !== time) {
                            t2 = st;
                            flashAt(st, points[1].price);
                        }
                    }
                    points[1] = { ...points[1], time: t2 };
                    points[2] = { ...points[2], time: t2 };
                }
            }
            else if (drag.original.type === "rect" && drag.original.points.length === 2) {
                // P66 §4 — eight-handle rectangle: corners 0-3, edges 4/5 (price
                // only) and 6/7 (time only). The pure market-space helper keeps the
                // semantics unit-tested; magnet applies to the dragged handle.
                let t2 = time, pr2 = price;
                if (snapPx) {
                    const s = snapPoint(time, price);
                    if (s.time !== time || s.price !== price) {
                        t2 = s.time;
                        pr2 = s.price;
                        flashAt(s.time, s.price);
                    }
                }
                const rp = rectHandleApply(points, drag.handle, t2, pr2);
                points[0] = rp[0];
                points[1] = rp[1];
            }
            else {
                let pt = { time, price };
                if (snapPx) {
                    const s = snapPoint(time, price);
                    if (s.time !== time || s.price !== price) {
                        pt = s;
                        flashAt(s.time, s.price);
                    }
                }
                points[drag.handle] = pt;
            }
            drag.drawing = { ...drag.original, points };
            drag.moved = true;
            scheduleHover(); // PHASE 62 fix #10: rAF-coalesced (was per-event)
        }
    };
    const finishDrag = (endY) => {
        const drag = dragRef.current;
        const conv = converterRef.current;
        snapFlashRef.current = null;
        if (!drag || !conv)
            return;
        if (endY != null)
            drag.endY = endY;
        if (drag.mode === "draw")
            return; // multi-point tool in progress — the NEXT click commits it
        if (drag.mode === "move" || drag.mode === "handle") {
            if (drag.drawing && drag.moved) {
                const next = drawingsRef.current.slice();
                // PHASE 62 fix #5: an RTDB merge mid-drag can shift the array —
                // resolve the slot by id (falling back to the captured index only
                // when the id is somehow missing).
                const idx = drag.drawing.id != null
                    ? next.findIndex((d) => d.id === drag.drawing.id)
                    : (drag.drawingIndex ?? -1);
                if (idx < 0)
                    return; // deleted mid-drag — nothing to commit
                next[idx] = drag.drawing;
                // group move: every other selected drawing shifts by the SAME delta
                if (groupOrigRef.current && drag.mode === "move") {
                    const d0 = drag.drawing.points[0];
                    const o0 = drag.original?.points[0];
                    if (d0 && o0) {
                        const dt = d0.time - o0.time;
                        const dp = d0.price - o0.price;
                        for (const [id, origPts] of groupOrigRef.current) {
                            if (id === drag.drawing.id)
                                continue;
                            const idx = next.findIndex((x) => x.id === id);
                            if (idx < 0 || origPts.length !== next[idx].points.length)
                                continue;
                            next[idx] = { ...next[idx], points: origPts.map((q) => ({ time: q.time + dt, price: q.price + dp })) };
                        }
                    }
                }
                cbRef.current.onChange(next);
            }
            groupOrigRef.current = null;
        }
        else if (drag.mode === "trade" && drag.trade) {
            if (drag.moved) {
                // P99.3 — SL/TP drags end in an explicit confirm step; the chart
                // decides (per kind) whether to commit directly or arm the bubble.
                // paneY anchors the bubble at the release point.
                if (cbRef.current.onTradeLineDragEnd)
                    cbRef.current.onTradeLineDragEnd({ ...drag.trade }, drag.endY ?? -1);
                else
                    cbRef.current.onTradeLineMove(drag.trade.positionId, drag.trade.kind, drag.trade.price);
            }
            else
                cbRef.current.onTradeLineClick?.({ ...drag.trade });
        }
        dragRef.current = null;
        redraw();
    };
    const onPointerUpCapture = (e) => {
        releaseTouch(e);
        const drag = dragRef.current;
        if (drag?.mode === "draw" && drag.drawing && toolRef.current && TOOL_POINT_COUNT[toolRef.current] === -1) {
            // freehand stroke ends → commit (or discard a stray dot)
            e.stopPropagation();
            const d = drag.drawing;
            dragRef.current = null;
            snapFlashRef.current = null;
            if (d.points.length >= 2) {
                cbRef.current.onChange([...drawingsRef.current, d]);
                cbRef.current.onSelect(d.id);
            }
            cbRef.current.onToolCommitted();
            redraw();
            return;
        }
        if (dragRef.current) {
            e.stopPropagation();
            const dragDraw = dragRef.current.mode === "draw" ? dragRef.current : null;
            // ---- TradingView gesture: press → drag → release finalizes ------------
            // A real drag (≥4px) that leaves a fixed-point tool exactly one point
            // short commits on RELEASE. Without this the stroke survived pointer-up
            // waiting for a second click — the tool looked stuck active and the
            // drawn line was invisible until that extra click. Plain click-click
            // remains the alternative; multi-point collectors (path/polyline) and
            // freehand keep their own commit rules.
            if (dragDraw?.drawing && toolRef.current) {
                const tool = toolRef.current;
                const wanted = TOOL_POINT_COUNT[tool];
                const d = dragDraw.drawing;
                // P46 §1.1 — position release-derive: press at entry, drag ≥4px,
                // release → the FULL three-level position commits from the gesture
                // (the drag side picks stop vs target; the other mirrors at 1:R)
                if (isPositionTool(tool) && d.points.length === 1 && dragDraw.positionPress) {
                    const conv = converterRef.current;
                    const p = conv ? localXY(e) : null;
                    const press = dragDraw.positionPress;
                    if (conv && p && (Math.abs(p.x - press.x) > 4 || Math.abs(p.y - press.y) > 4)) {
                        const time = conv.time(p.x);
                        const price = conv.price(p.y);
                        if (time != null && price != null) {
                            const s2 = snapPoint(time, price);
                            d.points = createPositionFromGesture(tool, d.points[0], s2, renderEnvRef.current?.tickSize);
                            e.stopPropagation();
                            dragRef.current = null;
                            snapFlashRef.current = null;
                            cbRef.current.onChange([...drawingsRef.current, d]);
                            cbRef.current.onToolCommitted();
                            cbRef.current.onSelect(d.id);
                            redraw();
                            return;
                        }
                    }
                    // short press → stay armed: the next click finalises (two-click flow)
                }
                if (wanted >= 2 && !CLICK_COLLECT_TOOLS.has(tool) && d.points.length === wanted - 1) {
                    const conv = converterRef.current;
                    const p = conv ? localXY(e) : null;
                    const lastPt = d.points[d.points.length - 1];
                    const px = conv?.x(lastPt.time) ?? -9999;
                    const py = conv?.y(lastPt.price) ?? -9999;
                    if (conv && p && (Math.abs(p.x - px) > 4 || Math.abs(p.y - py) > 4)) {
                        const time = conv.time(p.x);
                        const price = conv.price(p.y);
                        if (time != null && price != null) {
                            // P66 §3 — the release point snaps to OHLC exactly like a
                            // click-committed anchor (the old path skipped magnet entirely,
                            // so press-drag-release — the primary gesture — never snapped)
                            const sFinal = snapPoint(time, price);
                            const finalPt = snapLegMarket(d.points[d.points.length - 1], sFinal, shiftHeldNow(e), tool);
                            const drawing = { ...d, points: [...d.points, finalPt] };
                            if (tool === "measure") {
                                drawing.text = measureLabel(drawing.points[0], drawing.points[1]);
                            }
                            e.stopPropagation();
                            dragRef.current = null;
                            cbRef.current.onChange([...drawingsRef.current, drawing]);
                            cbRef.current.onToolCommitted();
                            cbRef.current.onSelect(drawing.id);
                            redraw();
                            return;
                        }
                    }
                }
            }
            // draw-mode drags survive the pointer-up: trend/fib/rect/etc. collect
            // one point per CLICK and commit when the tool's point count is reached
            // (the old code nulled the in-progress drawing here — multi-point tools
            // could never finish)
            if (dragRef.current && dragRef.current.mode !== "draw") {
                const convUp = converterRef.current;
                finishDrag(convUp ? localXY(e).y : undefined);
            }
        }
    };
    // touch gestures / browser cancellations: never leave a stuck draw or drag
    const onPointerCancelCapture = (e) => {
        releaseTouch(e);
        const drag = dragRef.current;
        snapFlashRef.current = null;
        if (!drag)
            return;
        e.stopPropagation();
        if (drag.mode === "draw" && drag.drawing && toolRef.current && TOOL_POINT_COUNT[toolRef.current] === -1) {
            // freehand stroke cancelled near its end → commit what was drawn
            const d = drag.drawing;
            dragRef.current = null;
            if (d.points.length >= 2) {
                cbRef.current.onChange([...drawingsRef.current, d]);
                cbRef.current.onSelect(d.id);
            }
            cbRef.current.onToolCommitted();
        }
        else if (drag.mode !== "draw") {
            // P99.3 — a browser-cancelled gesture (palm rejection, scroll steal)
            // must never COMMIT a trade-line drag: discard the preview instead.
            // The armed confirm flow stays available for a clean re-drag.
            if (drag.mode === "trade") {
                dragRef.current = null;
                redraw();
                return;
            }
            finishDrag();
        }
        // multi-point strokes in progress are discarded on cancel
        dragRef.current = null;
        redraw();
    };
    const onDoubleClickCapture = (e) => {
        // finishing a click-collected multi-point drawing wins over everything
        const drag = dragRef.current;
        if (drag?.mode === "draw" && drag.drawing && toolRef.current && CLICK_COLLECT_TOOLS.has(toolRef.current)) {
            const d = drag.drawing;
            dragRef.current = null;
            e.stopPropagation();
            e.preventDefault();
            if (d.points.length >= 2) {
                cbRef.current.onChange([...drawingsRef.current, d]);
                cbRef.current.onSelect(d.id);
            }
            cbRef.current.onToolCommitted();
            redraw();
            return;
        }
        const conv = converterRef.current;
        if (!conv)
            return;
        // P78 — an armed tool owns the double-click: letting it bubble reset the
        // chart scale (fit-content) in the middle of drawing
        if (toolRef.current) {
            e.stopPropagation();
            e.preventDefault();
            return;
        }
        if (lockedRef.current || hiddenAllRef.current)
            return;
        const p = localXY(e);
        const vis = visibleDrawings();
        const hit = hitTest(p, vis, canvasPts, conv.paneW, conv.paneH, hitScale());
        if (hit) {
            e.stopPropagation();
            cbRef.current.onSelect(vis[hit.index].id);
            cbRef.current.onEdit(vis[hit.index].id);
        }
    };
    // P78 — clear the hover highlight + grab cursor when the pointer exits the
    // pane; the highlight/cursor used to persist until the next pointermove
    const onPointerLeave = () => {
        if (!hoverRef.current)
            return;
        hoverRef.current = null;
        const el = canvasRef.current;
        if (el)
            el.style.cursor = "default";
        redraw();
    };
    const onContextMenuCapture = (e) => {
        // PHASE 94 — a long-press on touch also fires `contextmenu`; it must never
        // open the desktop drawing menu under an active finger. Desktop
        // right-click is unaffected (only recent touch activity suppresses).
        if (Date.now() - lastTouchAtRef.current < 1200) {
            e.preventDefault();
            e.stopPropagation();
            return;
        }
        const conv = converterRef.current;
        if (!conv)
            return;
        const p = localXY(e);
        e.preventDefault();
        e.stopPropagation();
        if (p.x > conv.paneW || p.y > conv.paneH)
            return;
        const vis = (lockedRef.current || hiddenAllRef.current) ? [] : visibleDrawings();
        const hit = hitTest(p, vis, canvasPts, conv.paneW, conv.paneH, hitScale());
        cbRef.current.onContextMenu(e.clientX, e.clientY, hit ? vis[hit.index].id : null);
    };
    // hover cursor updates without storms — one rAF per burst
    const hoverRaf = useRef(0);
    const scheduleHover = () => {
        if (hoverRaf.current)
            return;
        hoverRaf.current = requestAnimationFrame(() => {
            hoverRaf.current = 0;
            redraw();
        });
    };
    // ---- keyboard: delete / escape --------------------------------------------
    useEffect(() => {
        const onKey = (e) => {
            if (e.key === "Delete" || e.key === "Backspace") {
                const target = e.target;
                if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA"))
                    return;
                if (lockedRef.current)
                    return; // LOCK: objects are frozen (matches the disabled object-tree buttons)
                const multi = multiIdsRef.current;
                if (multi.length > 1 && onDeleteMany) {
                    e.preventDefault();
                    cbRef.current.onDeleteMany?.(multi);
                    cbRef.current.onSelect(null);
                    if (onSelectIds)
                        cbRef.current.onSelectIds?.([]);
                }
                else if (selectedRef.current) {
                    e.preventDefault();
                    cbRef.current.onDelete(selectedRef.current);
                    cbRef.current.onSelect(null);
                }
            }
            if (e.key === "Escape") {
                const target = e.target;
                if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA"))
                    return;
                dragRef.current = null;
                toolRef.current = null;
                cbRef.current.onSelect(null);
                cbRef.current.onSelectIds?.([]);
                redraw();
            }
            // Enter finishes a click-collected multi-point drawing (path/polyline)
            if (e.key === "Enter") {
                const drag = dragRef.current;
                if (drag?.mode === "draw" && drag.drawing && toolRef.current && CLICK_COLLECT_TOOLS.has(toolRef.current)) {
                    e.preventDefault();
                    const d = drag.drawing;
                    dragRef.current = null;
                    if (d.points.length >= 2) {
                        cbRef.current.onChange([...drawingsRef.current, d]);
                        cbRef.current.onSelect(d.id);
                    }
                    cbRef.current.onToolCommitted();
                    redraw();
                }
            }
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
        // handlers read through cbRef — stable for the mount lifetime
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    // ---- attach capture-phase listeners to the chart-area wrapper --------------
    // The wrapper is an ancestor of the chart: events seen here FIRST, and only
    // consumed gestures are stopped — pan/zoom/crosshair stay native otherwise.
    useEffect(() => {
        const host = attachEl();
        if (!host)
            return;
        host.addEventListener("pointerdown", onPointerDown, true);
        host.addEventListener("pointermove", onPointerMove, true);
        host.addEventListener("pointerup", onPointerUpCapture, true);
        host.addEventListener("pointercancel", onPointerCancelCapture, true);
        host.addEventListener("dblclick", onDoubleClickCapture, true);
        host.addEventListener("contextmenu", onContextMenuCapture, true);
        host.addEventListener("pointerleave", onPointerLeave, true);
        return () => {
            host.removeEventListener("pointerdown", onPointerDown, true);
            host.removeEventListener("pointermove", onPointerMove, true);
            host.removeEventListener("pointerup", onPointerUpCapture, true);
            host.removeEventListener("pointercancel", onPointerCancelCapture, true);
            host.removeEventListener("dblclick", onDoubleClickCapture, true);
            host.removeEventListener("contextmenu", onContextMenuCapture, true);
            host.removeEventListener("pointerleave", onPointerLeave, true);
        };
        // handlers close over refs only — stable for the lifetime of the mount
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    // ---- PHASE 94 — touch gate -------------------------------------------------
    // lightweight-charts pans / pinch-zooms / long-tap-crosshairs via TOUCH
    // events, while this layer consumes drawing gestures via POINTER events.
    // When a drawing gesture is live (drag, armed tool, two-finger pinch/pan)
    // the chart must not ALSO pan: capture the touch events before they reach
    // it. Empty-space touches stay native (single-finger pan, pinch, LC's
    // long-tap crosshair). Popups inside the chart area ([data-chart-ui]) keep
    // native touch so their lists can scroll.
    useEffect(() => {
        const host = attachEl();
        if (!host)
            return;
        const gated = (e) => {
            if (e.target?.closest?.("[data-chart-ui]"))
                return false;
            return !!(toolRef.current || dragRef.current || twoFingerRef.current);
        };
        const consume = (e) => {
            if (!gated(e))
                return;
            e.stopPropagation();
            e.preventDefault();
        };
        host.addEventListener("touchstart", consume, { capture: true, passive: false });
        host.addEventListener("touchmove", consume, { capture: true, passive: false });
        host.addEventListener("touchend", consume, { capture: true, passive: false });
        host.addEventListener("touchcancel", consume, { capture: true, passive: false });
        return () => {
            host.removeEventListener("touchstart", consume, { capture: true });
            host.removeEventListener("touchmove", consume, { capture: true });
            host.removeEventListener("touchend", consume, { capture: true });
            host.removeEventListener("touchcancel", consume, { capture: true });
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    useEffect(() => () => {
        if (hoverRaf.current)
            cancelAnimationFrame(hoverRaf.current);
    }, []);
    return (
    // fully transparent to pointer events — the wrapper (attachRef) feeds us
    // capture-phase events; this layer only renders. P78 FIX: z-15 — since
    // P64R2 the main chart host is z-10 with an OPAQUE canvas (bgColor), so
    // the old z-5 left every drawing UNDER the candles (invisible: users drew
    // and nothing appeared). z-15 sits above all chart panes but below the
    // replay hint (z-30) and dialogs (z-40+).
    <div ref={hostRef} className="pointer-events-none absolute inset-0 z-[15]">
      <canvas ref={canvasRef} className="pointer-events-none absolute inset-0 h-full w-full"/>
      {textDraft && (<div 
        /* PHASE 62 fix #2: WITHOUT data-chart-ui the tool handler treated
           editor clicks as chart clicks, appending a 2nd point to the text
           drawing — which the sanitizer then silently deleted on reload. */
        data-chart-ui="text-editor" className="pointer-events-auto absolute z-30 flex items-center gap-1 rounded-md border border-slate-600 bg-slate-900/95 px-1.5 py-1 shadow-xl" style={{
                left: Math.min(Math.max(4, textDraft.x), (converterRef.current?.paneW ?? textDraft.x) - 140),
                top: Math.min(Math.max(4, textDraft.y + 12), (converterRef.current?.paneH ?? textDraft.y) - 36),
            }}>
          <input autoFocus defaultValue="" placeholder="Text…" className="h-6 w-36 rounded bg-slate-800 px-2 text-xs text-slate-100 outline-none placeholder:text-slate-500" onKeyDown={(e) => {
                if (e.key === "Enter")
                    commitTextDrawing(e.target.value);
                else if (e.key === "Escape") {
                    e.preventDefault();
                    cancelTextDrawing();
                }
                e.stopPropagation();
            }} onBlur={(e) => {
                if (e.target.value.trim())
                    commitTextDrawing(e.target.value);
                else
                    cancelTextDrawing();
            }}/>
          <button title="Commit (Enter)" onMouseDown={(e) => e.preventDefault()} onClick={(e) => commitTextDrawing((e.currentTarget.previousSibling ?? { value: "" }).value)} className="flex h-6 w-6 items-center justify-center rounded bg-emerald-600/80 text-xs text-white hover:bg-emerald-600">
            ✓
          </button>
        </div>)}
    </div>);
});
DrawingCanvas.displayName = "DrawingCanvas";
const CHIP_H = 18;
function drawTradeLine(ctx, price, t, conv, dragging, 
/** vertical chip offset from label stacking (overlapping lines) */
stackOffset = 0, 
/** P66 §10 — the calling chart's rect collector */
chipRects = []) {
    const y = conv.y(price);
    if (y == null)
        return;
    const W = conv.paneW;
    const isEntry = t.kind === "entry" || t.kind === "order-entry";
    ctx.save();
    // line — error flash wins, then selection
    const lineColor = t.error ? "#ef4444" : t.color;
    ctx.strokeStyle = lineColor;
    ctx.lineWidth = t.selected ? 2.25 : 1.5;
    ctx.globalAlpha = dragging ? 1 : t.selected ? 0.95 : 0.8;
    ctx.setLineDash(isEntry ? [] : [7, 5]);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
    if (t.selected) {
        // subtle glow on the selected line — visible, not neon
        ctx.globalAlpha = 0.22;
        ctx.lineWidth = 6;
        ctx.stroke();
    }
    ctx.setLineDash([]);
    // ---- label chip (right-aligned inside the pane) --------------------------
    ctx.font = "10px ui-sans-serif, system-ui";
    const priceText = price.toFixed(t.digits);
    const segs = [];
    if (isEntry) {
        if (t.error)
            segs.push({ text: "!", fg: "#fecaca", bg: "#7f1d1d", bold: true });
        const sideBadge = t.kind === "order-entry" ? (t.label.split(" ")[1] ?? t.side?.toUpperCase() ?? "") : (t.side === "sell" ? "SELL" : "BUY");
        const kindBadge = t.kind === "order-entry" ? (t.label.split(" ")[0] ?? "ORDER") : "";
        segs.push({
            text: kindBadge ? `${kindBadge} ${sideBadge}` : sideBadge,
            fg: "#ffffff",
            bg: t.error ? "#dc2626" : t.side === "sell" ? "#dc2626" : "#16a34a",
            bold: true,
        });
        if (t.symbol)
            segs.push({ text: t.symbol, fg: "#cbd5e1", bold: true });
        if (t.lots != null)
            segs.push({ text: t.lots.toFixed(2), fg: "#94a3b8" });
        segs.push({ text: priceText, fg: "#e2e8f0" });
        // P99.2 — the phase reinstates the MT5 floating P/L on the position line
        // ("BUY 0.10 LOT — XAUUSD — +$24.50"): colored +/−$ recomputed every
        // second from the chart's own last price (t.pnl comes from the caller).
        if (t.pnl != null && Number.isFinite(t.pnl)) {
            segs.push({
                text: `${t.pnl >= 0 ? "+$" : "\u2212$"}${Math.abs(t.pnl).toFixed(2)}`,
                fg: t.pnl >= 0 ? "#34d399" : "#f87171", bold: true,
            });
        }
    }
    else {
        segs.push({ text: t.label, fg: "#ffffff", bg: t.error ? "#dc2626" : t.color, bold: true });
        segs.push({ text: priceText, fg: "#e2e8f0" });
        // P99.2 — MT5-style USD result beside the SL/TP price, computed at DRAW
        // time via the shared engine (real entry/direction/lots/contract size/
        // quote conversion) so a drag updates the estimate continuously.
        // Symbol-specific: the caller supplies pnlAt built from the position's
        // own instrument — never a hardcoded per-symbol formula.
        const est = t.pnlAt?.(price);
        if (est != null && Number.isFinite(est)) {
            segs.push({
                text: `${est >= 0 ? "+$" : "\u2212$"}${Math.abs(est).toFixed(2)}`,
                fg: est >= 0 ? "#34d399" : "#f87171", bold: true,
            });
        }
    }
    const PAD = 6, GAP = 4;
    const widths = segs.map((g) => ctx.measureText(g.text).width + (g.bg ? 8 : 0));
    const w = widths.reduce((a2, b2) => a2 + b2, 0) + PAD * 2 + GAP * (segs.length - 1);
    const chipY = y - CHIP_H / 2 + stackOffset;
    const chipX = W - w - 4;
    // collect for hit-testing (pointerdown → open panel)
    chipRects.push({ t, x: chipX, y: chipY, w, h: CHIP_H });
    ctx.globalAlpha = dragging ? 0.97 : 0.88;
    ctx.fillStyle = "rgba(13,21,38,0.92)";
    ctx.beginPath();
    ctx.roundRect(chipX, chipY, w, CHIP_H, 4);
    ctx.fill();
    ctx.strokeStyle = t.error ? "#ef4444" : t.selected ? "rgba(56,189,248,0.85)" : "rgba(148,163,184,0.28)";
    ctx.lineWidth = 1;
    ctx.stroke();
    // P99.2 — a drag-to-create line is NOT yet saved: dashed colored outline so
    // the armed level can never be mistaken for a confirmed one
    if (t.pending && !t.error) {
        ctx.strokeStyle = t.color;
        ctx.setLineDash([4, 3]);
        ctx.stroke();
        ctx.setLineDash([]);
    }
    ctx.globalAlpha = 1;
    // segments left→right
    let cx = chipX + PAD;
    for (let i = 0; i < segs.length; i++) {
        const g = segs[i];
        const gw = widths[i];
        if (g.bg) {
            ctx.fillStyle = g.bg;
            ctx.beginPath();
            ctx.roundRect(cx, chipY + 3, gw, CHIP_H - 6, 3);
            ctx.fill();
            ctx.fillStyle = g.fg;
        }
        else {
            ctx.fillStyle = g.fg;
        }
        ctx.fillText(g.text, cx + (g.bg ? 4 : 0), chipY + 12.5);
        cx += gw + GAP;
    }
    if (!isEntry) {
        // grip dots to hint draggability
        ctx.fillStyle = lineColor;
        for (const dx of [-8, -1]) {
            ctx.beginPath();
            ctx.arc(10 + dx + 4, y, 2, 0, Math.PI * 2);
            ctx.fill();
        }
    }
    ctx.restore();
}
