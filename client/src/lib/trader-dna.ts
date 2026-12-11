/**
 * trader-dna — PHASE 156: personal trading behavior analytics.
 *
 * PURE functions, zero Firebase/React imports (unit-tested under node --test
 * and memoized in the UI). Everything is computed from the journal's REAL
 * trade records — realized PnL only (the journal `profit` field is the
 * realized result of a completed trade). No fabricated scores: every
 * dimension is gated by a sufficiency check and renders "Not enough data"
 * until the gate passes. Original records are never modified.
 *
 * Data integrity rules (spec §5):
 *  · dedupe by record id AND by an intrinsic identity key (symbol+side+
 *    entry+exit+open-minute) — CSV imports and double syncs cannot double-count;
 *  · "completed" = has an exit price and a finite profit; open/incomplete
 *    trades are counted but excluded from every completed-trade metric;
 *  · source classification rides the existing tradeSource() semantics
 *    (prop | external | manual — legacy rows read as manual);
 *  · trade COUNT is the journal record count — one closed position = one
 *    record (partial closes on prop accounts each land as their own record);
 *  · sessions use UTC open-time windows (Asia 22:00–06:59, London
 *    07:00–12:59, New York 13:00–21:59) — the same fixed windows the
 *    server history uses (api/_src/lib/hist-sessions.ts concept);
 *  · missing/invalid records are skipped, never invented.
 */

export type DnaWindow = 7 | 30 | 90 | "all";
export type DnaSourceFilter = "all" | "prop" | "external" | "manual";

/** Structural input — anything shaped like a journal trade (see use-trades). */
export interface DnaTradeIn {
  id: string;
  assetName?: string;
  instrumentSymbol?: string;
  type?: string;
  entryPrice?: number | null;
  exitPrice?: number | null;
  lotSize?: number | null;
  profit: number;
  timestamp: number;
  exitTime?: number | null;
  slPrice?: number | null;
  tpPrice?: number | null;
  riskReward?: number | null;
  source?: string | null;
}

export interface DnaDimension {
  id: "risk" | "consistency" | "patience" | "balance" | "sessions" | "position";
  label: string;
  /** 0–100, or null when the sufficiency gate fails */
  score: number | null;
  sufficient: boolean;
  /** completed trades the dimension actually used */
  n: number;
  /** the exact formula, printed in the UI for transparency */
  formula: string;
  /** the concrete inputs behind the score */
  detail: string;
}

export interface DnaInsight {
  id: string;
  text: string;
}

export interface DnaSessionStat {
  session: "Asia" | "London" | "New York";
  n: number;
  net: number;
  wins: number;
  winRate: number;
}

export interface DnaResult {
  dimensions: DnaDimension[];
  overall: number | null;
  strongest: { id: DnaDimension["id"]; label: string; score: number } | null;
  weakest: { id: DnaDimension["id"]; label: string; score: number } | null;
  style: string;
  insights: DnaInsight[];
  stats: {
    completed: number;
    incomplete: number;
    duplicates: number;
    activeDays: number;
    netPnl: number;
    wins: number;
    losses: number;
    avgWin: number | null;
    avgLoss: number | null;
    profitFactor: number | null;
    winRate: number | null;
    medianHoldMin: number | null;
    tradesPerDay: number | null;
    bestSession: DnaSessionStat | null;
    sessions: DnaSessionStat[];
    windowLabel: string;
    sourceLabel: string;
    firstTradeAt: number | null;
    lastTradeAt: number | null;
    generatedAt: number;
  };
}

const MIN_TRADES = 10;
const MIN_DAYS = 5;

function r2(v: number): number {
  return Math.round((Number(v) || 0) * 100) / 100;
}
function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}
function stdev(xs: number[]): number {
  if (xs.length < 2) return 0;
  const m = xs.reduce((s, x) => s + x, 0) / xs.length;
  const v = xs.reduce((s, x) => s + (x - m) * (x - m), 0) / (xs.length - 1);
  return Math.sqrt(Math.max(0, v));
}
function median(xs: number[]): number {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}
function cv(xs: number[]): number {
  const mean = xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0;
  if (mean === 0) return 0;
  return stdev(xs) / Math.abs(mean);
}
/** a finite number that is not NaN/Infinity */
function fin(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}
function dayKey(ts: number): string {
  return new Date(ts).toISOString().slice(0, 10);
}

/** UTC session of an open timestamp (fixed windows, matching the server). */
export function sessionOf(ts: number): "Asia" | "London" | "New York" {
  const h = new Date(ts).getUTCHours();
  if (h >= 7 && h <= 12) return "London";
  if (h >= 13 && h <= 21) return "New York";
  return "Asia"; // 22–06 (+ any unmapped hour)
}

interface DnaTrade {
  id: string;
  symbol: string;
  side: string;
  pnl: number;
  open: number;
  close: number | null;
  exitPrice: number | null;
  lots: number | null;
  sl: number | null;
  tp: number | null;
  rr: number | null;
  source: "prop" | "external" | "manual";
}

function normalize(raw: DnaTradeIn[]): { trades: DnaTrade[]; duplicates: number } {
  const byId = new Set<string>();
  const byIntrinsic = new Set<string>();
  const trades: DnaTrade[] = [];
  let duplicates = 0;
  for (const t of raw) {
    if (!t || typeof t !== "object") continue;
    const open = Number(t.timestamp);
    if (!fin(open) || open <= 0) continue; // invalid record — skipped, not invented
    const pnl = Number(t.profit);
    if (!fin(pnl)) continue;
    if (byId.has(String(t.id))) { duplicates++; continue; }
    byId.add(String(t.id));
    const symbol = String(t.instrumentSymbol || t.assetName || "?");
    const side = String(t.type || "BUY").toUpperCase();
    const entry = fin(t.entryPrice) ? Number(t.entryPrice) : null;
    const exit = fin(t.exitPrice) ? Number(t.exitPrice) : null;
    const intrinsic = `${symbol}|${side}|${entry}|${exit}|${Math.round(open / 60000)}|${r2(pnl)}`;
    if (byIntrinsic.has(intrinsic)) { duplicates++; continue; }
    byIntrinsic.add(intrinsic);
    trades.push({
      id: String(t.id),
      symbol,
      side,
      pnl,
      open,
      close: fin(t.exitTime) && Number(t.exitTime) > 0 ? Number(t.exitTime) : null,
      lots: fin(t.lotSize) && Number(t.lotSize) > 0 ? Number(t.lotSize) : null,
      sl: fin(t.slPrice) && Number(t.slPrice) > 0 ? Number(t.slPrice) : null,
      tp: fin(t.tpPrice) && Number(t.tpPrice) > 0 ? Number(t.tpPrice) : null,
      rr: fin(t.riskReward) && Number(t.riskReward) > 0 ? Number(t.riskReward) : null,
      exitPrice: fin(t.exitPrice) ? Number(t.exitPrice) : null,
      source: t.source === "prop" || t.source === "external" ? t.source : "manual",
    });
  }
  return { trades, duplicates };
}

/**
 * The engine. `trades` are the raw journal records (newest-first or any
 * order — the engine sorts internally). Returns gated dimension scores,
 * the overall DNA (only when ≥4 dimensions are sufficient), rule-based
 * insights backed by the actual numbers, and the transparent stats block.
 */
export function computeTraderDna(
  rawTrades: DnaTradeIn[],
  opts: { window: DnaWindow; source: DnaSourceFilter; now?: number },
): DnaResult {
  const now = opts.now ?? Date.now();
  const { trades: all, duplicates } = normalize(rawTrades);

  // source filter (prop / external / manual / all)
  const bySource = opts.source === "all" ? all : all.filter((t) => t.source === opts.source);

  // completed vs incomplete: a completed trade has an exit price and a
  // finite realized PnL (journal `profit`); open/incomplete are excluded
  // from every completed-trade metric but reported in the stats block.
  const completedAll = bySource.filter((t) => t.exitPrice != null && t.exitPrice > 0);

  // time window on the close (falls back to open when exitTime is missing)
  const windowDays = opts.window === "all" ? null : opts.window;
  const inWindow = (t: DnaTrade): boolean => {
    if (windowDays == null) return true;
    const ref = t.close ?? t.open;
    return ref >= now - windowDays * 86400000;
  };
  const trades = completedAll.filter(inWindow).sort((a, b) => a.open - b.open);

  const n = trades.length;
  const wins = trades.filter((t) => t.pnl > 0);
  const losses = trades.filter((t) => t.pnl < 0);
  const grossWin = wins.reduce((s, t) => s + t.pnl, 0);
  const grossLoss = Math.abs(losses.reduce((s, t) => s + t.pnl, 0));
  const netPnl = r2(trades.reduce((s, t) => s + t.pnl, 0));
  const avgWin = wins.length ? r2(grossWin / wins.length) : null;
  const avgLoss = losses.length ? r2(grossLoss / losses.length) : null;
  const pf = grossLoss > 0 ? r2(grossWin / grossLoss) : wins.length ? Infinity : null;
  const winRate = n ? wins.length / n : null;

  const dayMap = new Map<string, number>();
  for (const t of trades) dayMap.set(dayKey(t.close ?? t.open), (dayMap.get(dayKey(t.close ?? t.open)) || 0) + t.pnl);
  const daily = [...dayMap.values()];
  const activeDays = daily.length;
  const profitDays = daily.filter((v) => v > 0).length;
  const tradesPerDay = activeDays ? Math.round((n / activeDays) * 10) / 10 : null;

  // session stats (UTC open-time windows)
  const sessMap = new Map<DnaSessionStat["session"], { n: number; net: number; wins: number }>();
  for (const t of trades) {
    const s = sessionOf(t.open);
    const cur = sessMap.get(s) || { n: 0, net: 0, wins: 0 };
    cur.n++;
    cur.net += t.pnl;
    if (t.pnl > 0) cur.wins++;
    sessMap.set(s, cur);
  }
  const sessions: DnaSessionStat[] = (["Asia", "London", "New York"] as const).map((session) => {
    const s = sessMap.get(session) || { n: 0, net: 0, wins: 0 };
    return { session, n: s.n, net: r2(s.net), wins: s.wins, winRate: s.n ? Math.round((s.wins / s.n) * 100) : 0 };
  });
  const bestSession = sessions.filter((s) => s.n >= 8).sort((a, b) => b.net - a.net)[0] || null;

  const holds = trades.filter((t) => t.close != null && t.close > t.open).map((t) => ((t.close as number) - t.open) / 60000);
  const medianHoldMin = holds.length >= Math.ceil(n * 0.6) && n > 0 ? Math.round(median(holds)) : null;

  // worst loss streak
  let worstStreak = 0;
  let curStreak = 0;
  for (const t of trades) {
    if (t.pnl < 0) { curStreak++; worstStreak = Math.max(worstStreak, curStreak); } else curStreak = 0;
  }

  const mk = (
    id: DnaDimension["id"], label: string, score: number | null, used: number,
    formula: string, detail: string,
  ): DnaDimension => ({ id, label, score, sufficient: score != null, n: used, formula, detail });

  // ---- 1. Risk Discipline -------------------------------------------------
  const withSl = trades.filter((t) => t.sl != null).length;
  const lotsKnown = trades.filter((t) => t.lots != null);
  let riskScore: number | null = null;
  let riskDetail = "";
  if (n >= MIN_TRADES) {
    const slRate = withSl / n;
    const sizeConsistency = lotsKnown.length >= Math.ceil(n * 0.6) ? clamp(1 - cv(lotsKnown.map((t) => t.lots as number)), 0, 1) : null;
    const streakComponent = 1 - worstStreak / Math.max(1, n);
    const parts: string[] = [`SL on ${Math.round(slRate * 100)}%`];
    let acc = 0.45 * slRate;
    let w = 0.45;
    if (sizeConsistency != null) { acc += 0.35 * sizeConsistency; w += 0.35; parts.push(`lot CV ${Math.round((1 - sizeConsistency) * 100)}%`); }
    acc += 0.20 * streakComponent;
    w += 0.20;
    parts.push(`worst streak ${worstStreak}/${n}`);
    riskScore = Math.round(clamp(100 * (acc / w), 0, 100));
    riskDetail = parts.join(" · ");
  }
  const risk = mk("risk", "Risk Discipline", riskScore, n,
    "45% × SL-recorded share + 35% × position-size consistency (1 − CV of lots) + 20% × (1 − worst loss streak / trades). Gate: ≥10 completed trades.",
    riskDetail);

  // ---- 2. Trading Consistency --------------------------------------------
  let consScore: number | null = null;
  let consDetail = "";
  if (activeDays >= MIN_DAYS && n >= MIN_TRADES) {
    const profitShare = profitDays / activeDays;
    const cvDaily = daily.length ? stdev(daily) / (daily.reduce((s, x) => s + Math.abs(x), 0) / daily.length || 1) : 0;
    const stability = 1 / (1 + cvDaily);
    consScore = Math.round(clamp(100 * (0.5 * profitShare + 0.5 * stability), 0, 100));
    consDetail = `${profitDays}/${activeDays} profitable days · day-PnL variability CV ${Math.round(cvDaily * 100)}%`;
  }
  const consistency = mk("consistency", "Trading Consistency", consScore, n,
    "50% × profitable-day share + 50% × day-PnL stability (1/(1+CV of daily net)). Gate: ≥10 completed trades across ≥5 active days.",
    consDetail);

  // ---- 3. Patience ---------------------------------------------------------
  let patScore: number | null = null;
  let patDetail = "";
  if (n >= MIN_TRADES) {
    const gaps: number[] = [];
    for (let i = 1; i < trades.length; i++) {
      const dt = (trades[i].open - trades[i - 1].open) / 60000;
      if (dt > 0) gaps.push(dt);
    }
    const medGap = gaps.length ? median(gaps) : 0;
    const gapScore = clamp((100 * Math.log1p(medGap)) / Math.log1p(180), 0, 100);
    const overtrade = (tradesPerDay ?? 0) > 6 ? 0.85 : 1;
    patScore = Math.round(clamp(gapScore * overtrade, 0, 100));
    patDetail = `median gap between entries ${Math.round(medGap)} min · ${tradesPerDay ?? 0} trades/active day${overtrade < 1 ? " · overtrading penalty applied" : ""}`;
  }
  const patience = mk("patience", "Patience", patScore, n,
    "Log-scaled median minutes between consecutive entries (180 min → 100) × 0.85 penalty when >6 trades/active day. Gate: ≥10 completed trades.",
    patDetail);

  // ---- 4. Win/Loss Balance -------------------------------------------------
  let balScore: number | null = null;
  let balDetail = "";
  if (n >= MIN_TRADES) {
    const pfScore = pf == null ? 50 : pf === Infinity ? 100 : clamp(50 + (50 * Math.log(pf)) / Math.log(3), 0, 100);
    const wrScore = clamp((winRate ?? 0) * 125, 0, 100);
    balScore = Math.round(clamp(0.5 * pfScore + 0.5 * wrScore, 0, 100));
    balDetail = `PF ${pf === Infinity ? "∞" : pf?.toFixed(2)} · win rate ${Math.round((winRate ?? 0) * 100)}% · avg win $${avgWin?.toFixed(2)} / avg loss $${avgLoss?.toFixed(2)}`;
  }
  const balance = mk("balance", "Win/Loss Balance", balScore, n,
    "50% × profit-factor score (50 + 50·ln PF / ln 3, PF 1 → 50, PF 3 → 100) + 50% × win-rate score (WR × 125). Gate: ≥10 completed trades.",
    balDetail);

  // ---- 5. Session Performance ---------------------------------------------
  let sessScore: number | null = null;
  let sessDetail = "";
  if (n >= MIN_TRADES) {
    const totalN = sessions.reduce((s, x) => s + x.n, 0) || 1;
    const weightedWr = sessions.reduce((s, x) => s + x.n * x.winRate, 0) / totalN;
    const posSessions = sessions.filter((s) => s.net > 0).length;
    sessScore = Math.round(clamp(weightedWr + (posSessions / sessions.length - 0.5) * 20, 0, 100));
    sessDetail = sessions.map((s) => `${s.session} ${s.n}t ${s.winRate}% (${s.net >= 0 ? "+" : "-"}$${Math.abs(s.net).toFixed(0)})`).join(" · ");
  }
  const sessionDim = mk("sessions", "Session Performance", sessScore, n,
    "Trade-count-weighted win rate across Asia/London/New York (UTC open-time windows) ± 20 for the profitable-session share. Gate: ≥10 completed trades.",
    sessDetail);

  // ---- 6. Position Management ---------------------------------------------
  let posScore: number | null = null;
  let posDetail = "";
  const withTp = trades.filter((t) => t.tp != null).length;
  const withBoth = trades.filter((t) => t.sl != null && t.tp != null).length;
  if (n >= MIN_TRADES && medianHoldMin != null) {
    const tpRate = withTp / n;
    const bothRate = withBoth / n;
    const holdConsistency = holds.length ? clamp(1 - cv(holds), 0, 1) : null;
    let acc = 0.4 * tpRate + 0.3 * bothRate;
    let w = 0.7;
    if (holdConsistency != null) { acc += 0.3 * holdConsistency; w += 0.3; }
    posScore = Math.round(clamp(100 * (acc / w), 0, 100));
    posDetail = `TP on ${Math.round(tpRate * 100)}% · SL+TP both ${Math.round(bothRate * 100)}% · median hold ${medianHoldMin} min`;
  }
  const position = mk("position", "Position Management", posScore, n,
    "40% × TP-recorded share + 30% × SL&TP-both share + 30% × holding-time consistency (1 − CV), when ≥60% of trades carry an exit timestamp. Gate: ≥10 completed trades.",
    posDetail);

  const dimensions = [risk, consistency, patience, balance, sessionDim, position];
  const sufficient = dimensions.filter((d) => d.score != null) as (DnaDimension & { score: number })[];
  const overall = sufficient.length >= 4
    ? Math.round(sufficient.reduce((s, d) => s + d.score, 0) / sufficient.length)
    : null;
  const sorted = [...sufficient].sort((a, b) => b.score - a.score);
  const strongest = sorted[0] ? { id: sorted[0].id, label: sorted[0].label, score: sorted[0].score } : null;
  const weakest = sorted.length > 1 ? { id: sorted[sorted.length - 1].id, label: sorted[sorted.length - 1].label, score: sorted[sorted.length - 1].score } : null;

  // ---- style summary (rule-based from actual stats) ------------------------
  const styleParts: string[] = [];
  if (medianHoldMin != null) {
    if (medianHoldMin < 15) styleParts.push(`Scalping profile — median hold ${medianHoldMin} min`);
    else if (medianHoldMin < 240) styleParts.push(`Intraday profile — median hold ${medianHoldMin} min`);
    else styleParts.push(`Swing profile — median hold ${(medianHoldMin / 60).toFixed(1)} h`);
  }
  if (tradesPerDay != null) styleParts.push(`${tradesPerDay} trades per active day`);
  if (bestSession) styleParts.push(`${bestSession.session} session carries the strongest net`);
  const style = styleParts.join(" · ") || "No completed trades in this window yet";

  // ---- insights (each backed by an actual calculation) ---------------------
  const insights: DnaInsight[] = [];
  if (bestSession) {
    const overallAvg = n ? netPnl / n : 0;
    const sAvg = bestSession.net / bestSession.n;
    insights.push({
      id: "best-session",
      text: `Your ${bestSession.session} session is the strongest: ${bestSession.n} trades, ${bestSession.winRate}% win rate, ${sAvg >= 0 ? "+" : "-"}$${Math.abs(sAvg).toFixed(2)} average net (overall ${overallAvg >= 0 ? "+" : "-"}$${Math.abs(overallAvg).toFixed(2)}/trade).`,
    });
  }
  if (avgWin != null && avgLoss != null && losses.length >= 3) {
    const ratio = avgWin / avgLoss;
    if (ratio >= 1.3) insights.push({ id: "rr-positive", text: `Your average winning trade (+$${avgWin.toFixed(2)}) is ${Math.round((ratio - 1) * 100)}% larger than your average losing trade (-$${avgLoss.toFixed(2)}) — the asymmetry works in your favor.` });
    else if (ratio <= 0.77) insights.push({ id: "rr-negative", text: `Your average losing trade (-$${avgLoss.toFixed(2)}) is ${Math.round((1 / ratio - 1) * 100)}% larger than your average winning trade (+$${avgWin.toFixed(2)}) — cutting losers earlier is your biggest lever.` });
  }
  // frequency after losses vs after wins (revenge-trading check)
  const gapsAfter: { afterLoss: number[]; afterWin: number[] } = { afterLoss: [], afterWin: [] };
  for (let i = 1; i < trades.length; i++) {
    const dt = (trades[i].open - trades[i - 1].open) / 60000;
    if (dt <= 0) continue;
    if (trades[i - 1].pnl < 0) gapsAfter.afterLoss.push(dt);
    else if (trades[i - 1].pnl > 0) gapsAfter.afterWin.push(dt);
  }
  if (gapsAfter.afterLoss.length >= 8 && gapsAfter.afterWin.length >= 8) {
    const medLoss = median(gapsAfter.afterLoss);
    const medWin = median(gapsAfter.afterWin);
    if (medWin > 0 && medLoss < medWin * 0.75) {
      insights.push({ id: "revenge", text: `You enter the next trade about ${Math.round((1 - medLoss / medWin) * 100)}% faster after a loss (median ${Math.round(medLoss)} min vs ${Math.round(medWin)} min after wins) — a revenge-trading pattern worth watching.` });
    }
  }
  if (pf != null && n >= MIN_TRADES) {
    insights.push({
      id: "pf",
      text: pf === Infinity
        ? `No losing trade in this window — gross wins $${grossWin.toFixed(2)}, gross losses $0.00 across ${n} trades.`
        : pf >= 1.5
          ? `Profit factor is ${pf.toFixed(2)} — you earn $${pf.toFixed(2)} per $1 lost across this window.`
          : `Profit factor is ${pf.toFixed(2)} — gross wins ($${grossWin.toFixed(2)}) do not yet cover gross losses ($${grossLoss.toFixed(2)}) with margin.`,
    });
  }
  if (n >= MIN_TRADES) {
    insights.push({ id: "sl", text: `A stop-loss is recorded on ${Math.round((withSl / n) * 100)}% of completed trades${withSl / n < 0.5 ? " — logging SLs makes your risk discipline measurable" : ""}.` });
  }
  // best weekday (≥8 trades that weekday)
  const dowMap = new Map<number, { n: number; net: number }>();
  for (const t of trades) {
    const d = new Date(t.close ?? t.open).getUTCDay();
    const cur = dowMap.get(d) || { n: 0, net: 0 };
    cur.n++; cur.net += t.pnl;
    dowMap.set(d, cur);
  }
  const dowNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const bestDow = [...dowMap.entries()].filter(([, v]) => v.n >= 8).sort((a, b) => b[1].net - a[1].net)[0];
  if (bestDow) insights.push({ id: "dow", text: `${dowNames[bestDow[0]]} is your most profitable weekday: +$${bestDow[1].net.toFixed(2)} net over ${bestDow[1].n} trades.` });

  const windowLabel = opts.window === "all" ? "All time" : `Last ${opts.window} days`;
  const sourceLabel = opts.source === "all" ? "All sources" : opts.source === "prop" ? "Prop accounts" : opts.source === "external" ? "External brokers" : "Manual entries";
  const times = trades.map((t) => t.close ?? t.open);

  return {
    dimensions,
    overall,
    strongest,
    weakest,
    style,
    insights,
    stats: {
      completed: n,
      incomplete: bySource.filter((t) => !(t.exitPrice != null && t.exitPrice > 0)).length,
      duplicates,
      activeDays,
      netPnl,
      wins: wins.length,
      losses: losses.length,
      avgWin,
      avgLoss,
      profitFactor: pf == null ? null : pf === Infinity ? Infinity : pf,
      winRate: winRate == null ? null : Math.round(winRate * 100) / 100,
      medianHoldMin,
      tradesPerDay,
      bestSession,
      sessions,
      windowLabel,
      sourceLabel,
      firstTradeAt: times.length ? Math.min(...times) : null,
      lastTradeAt: times.length ? Math.max(...times) : null,
      generatedAt: now,
    },
  };
}
