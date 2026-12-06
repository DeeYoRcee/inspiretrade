/* PHASE 110 — Vercel Fluid Active CPU Forensic Audit (English, report scene, Profile A)
 * Cover: R1 (Pure Paragraph Left) + DM-1 palette. 3 sections: cover / TOC / body.
 * All findings sourced from the 2026-12-06 repository audit (commit 85d932f).
 */
const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell,
  ImageRun, PageBreak, Header, Footer, PageNumber, NumberFormat,
  AlignmentType, HeadingLevel, WidthType, BorderStyle, ShadingType,
  SectionType, TableOfContents, TableLayoutType,
} = require("docx");
const fs = require("fs");

/* ── palette (DM-1 table tokens for white-page tables) ── */
const T = { headerBg: "1B6B7A", headerText: "FFFFFF", innerLine: "C8DDE2", surface: "EDF3F5" };
const HEAD_COLOR = "0B3A44";
const COVER = { bg: "162235", titleColor: "FFFFFF", subtitleColor: "B0B8C0", metaColor: "90989F", footerColor: "687078", accent: "37DCF2" };

const NB = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
const noBorders = { top: NB, bottom: NB, left: NB, right: NB };
const allNoBorders = { ...noBorders, insideHorizontal: NB, insideVertical: NB };

/* ── helpers ── */
const FONT = { ascii: "Times New Roman", eastAsia: "SimSun" };
function h1(text) {
  return new Paragraph({ heading: HeadingLevel.HEADING_1, alignment: AlignmentType.CENTER,
    spacing: { before: 360, after: 160, line: 312 },
    children: [new TextRun({ text, bold: true, size: 32, color: HEAD_COLOR, font: FONT })] });
}
function h2(text) {
  return new Paragraph({ heading: HeadingLevel.HEADING_2,
    spacing: { before: 240, after: 120, line: 312 },
    children: [new TextRun({ text, bold: true, size: 30, color: HEAD_COLOR, font: FONT })] });
}
function h3(text) {
  return new Paragraph({ heading: HeadingLevel.HEADING_3,
    spacing: { before: 200, after: 100, line: 312 },
    children: [new TextRun({ text, bold: true, size: 28, color: HEAD_COLOR, font: FONT })] });
}
function p(text, opts = {}) {
  return new Paragraph({ alignment: AlignmentType.LEFT, spacing: { after: 120, line: 312 },
    children: [new TextRun({ text, size: 24, color: "000000", font: FONT, ...opts })] });
}
function pRuns(runs) {
  return new Paragraph({ alignment: AlignmentType.LEFT, spacing: { after: 120, line: 312 }, children: runs });
}
function b(text) { return new TextRun({ text, bold: true, size: 24, color: "000000", font: FONT }); }
function r(text) { return new TextRun({ text, size: 24, color: "000000", font: FONT }); }
function cap(n, text) {
  return new Paragraph({ keepNext: true, spacing: { before: 160, after: 80, line: 312 },
    children: [new TextRun({ text: `Table ${n}: ${text}`, bold: true, size: 21, color: "000000", font: FONT })] });
}
function figCap(n, text) {
  return new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 80, after: 160, line: 312 },
    children: [new TextRun({ text: `Figure ${n}: ${text}`, size: 21, color: "404040", font: FONT })] });
}
function cell(text, o = {}) {
  return new TableCell({
    width: { size: o.w || 20, type: WidthType.PERCENTAGE },
    shading: o.fill ? { type: ShadingType.CLEAR, fill: o.fill } : undefined,
    margins: { top: 60, bottom: 60, left: 100, right: 100 },
    children: [new Paragraph({ alignment: o.center ? AlignmentType.CENTER : AlignmentType.LEFT,
      spacing: { line: 312 },
      children: [new TextRun({ text: String(text), bold: !!o.bold, size: 19,
        color: o.color || "000000", font: FONT })] })],
  });
}
function tbl(headers, rows, widths) {
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    layout: TableLayoutType.FIXED,
    borders: {
      top: { style: BorderStyle.SINGLE, size: 2, color: T.headerBg },
      bottom: { style: BorderStyle.SINGLE, size: 2, color: T.headerBg },
      left: NB, right: NB,
      insideHorizontal: { style: BorderStyle.SINGLE, size: 1, color: T.innerLine },
      insideVertical: NB,
    },
    rows: [
      new TableRow({ tableHeader: true, cantSplit: true,
        children: headers.map((t, i) => cell(t, { w: widths[i], fill: T.headerBg, color: T.headerText, bold: true })) }),
      ...rows.map((row, ri) => new TableRow({ cantSplit: true,
        children: row.map((t, i) => cell(t, { w: widths[i], fill: ri % 2 === 0 ? T.surface : "FFFFFF" })) })),
    ],
  });
}

/* ── scaling arithmetic (computed, printed for verification) ── */
const ACTIVE_REQ_MIN = 12 + 20 + 30 + 18.7 + 1.33; // heartbeat 12 + quote 20 + forex 30 + snapshot 18.7 + news 1.33
const IDLE_REQ_MIN = 1.33;
function scale(nUsers, hoursPerDay) {
  const perMin = ACTIVE_REQ_MIN * nUsers;
  const perDay = perMin * 60 * hoursPerDay;
  return { perMin: Math.round(perMin), perDay: Math.round(perDay) };
}
const ACTIVE_HOURS = 8; // stated assumption: 8 active-equivalent hours per day per active user
const scales = [1, 100, 1000, 10000].map((n) => ({ n, ...scale(n, ACTIVE_HOURS) }));
console.log("ACTIVE req/min baseline:", ACTIVE_REQ_MIN.toFixed(2), "idle:", IDLE_REQ_MIN);
for (const s of scales) console.log(`users=${s.n}  req/min=${s.perMin}  req/day(8h)=${s.perDay}`);

/* ── cover (R1) ── */
function estimateTextWidth(text, pt) {
  let w = 0;
  for (const ch of text) w += /[\u4e00-\u9fff\u3000-\u303f]/.test(ch) ? pt * 20 : pt * 11;
  return w;
}
function calcTitleLayout(title, maxWidthTwips, preferredPt = 40, minPt = 24) {
  let titlePt = preferredPt, lines = [title];
  const fits = (ls, pt) => ls.every((l) => estimateTextWidth(l, pt) <= maxWidthTwips);
  while (titlePt >= minPt) {
    const cpl = Math.floor(maxWidthTwips / (titlePt * 11));
    const words = title.split(" ");
    lines = []; let cur = "";
    for (const wd of words) {
      const cand = cur ? cur + " " + wd : wd;
      if (estimateTextWidth(cand, titlePt) <= maxWidthTwips) cur = cand;
      else { if (cur) lines.push(cur); cur = wd; }
    }
    if (cur) lines.push(cur);
    if (lines.length <= 3 && fits(lines, titlePt)) break;
    titlePt -= 2;
  }
  return { titlePt, titleLines: lines };
}
function buildCoverR1(cfg) {
  const P = cfg.palette;
  const padL = 1200, padR = 800;
  const availableWidth = 11906 - padL - padR - 300;
  const { titlePt, titleLines } = calcTitleLayout(cfg.title, availableWidth, 40, 24);
  const titleSize = titlePt * 2;
  // dynamic spacing (calcCoverSpacing, simplified for this fixed content set)
  const titleH = titleLines.length * (titlePt * 23 + 200);
  const subH = 12 * 23 + 600, engH = 9 * 23 + 600, metaH = cfg.metaLines.length * (10 * 23 + 100);
  const contentH = titleH + subH + engH + metaH + 400 + 3 * 300;
  const remaining = Math.max(16838 - 1200 - contentH, 400);
  const bottomSpacing = Math.max(Math.floor(remaining * 0.45), 800);
  const topSpacing = Math.max(Math.floor(remaining * 0.45), 400);
  const accentLeft = { style: BorderStyle.SINGLE, size: 8, color: P.accent, space: 12 };
  const children = [];
  children.push(new Paragraph({ spacing: { before: topSpacing } }));
  children.push(new Paragraph({
    indent: { left: padL, right: padR }, spacing: { after: 500 },
    border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: P.accent, space: 8 } },
    children: [new TextRun({ text: cfg.englishLabel.split("").join("  "), size: 18, color: P.accent,
      font: { ascii: "Arial", eastAsia: "SimHei" }, characterSpacing: 40 })],
  }));
  titleLines.forEach((line, i) => children.push(new Paragraph({
    indent: { left: padL },
    spacing: { after: i < titleLines.length - 1 ? 100 : 300, line: Math.ceil(titlePt * 23), lineRule: "atLeast" },
    children: [new TextRun({ text: line, size: titleSize, bold: true, color: P.titleColor,
      font: { ascii: "Arial", eastAsia: "SimHei" } })],
  })));
  children.push(new Paragraph({
    indent: { left: padL, right: padR }, spacing: { after: 800 },
    children: [new TextRun({ text: cfg.subtitle, size: 24, color: P.subtitleColor,
      font: { ascii: "Arial", eastAsia: "Microsoft YaHei" } })],
  }));
  for (const line of cfg.metaLines) {
    children.push(new Paragraph({
      indent: { left: padL + 200 }, spacing: { after: 80 }, border: { left: accentLeft },
      children: [new TextRun({ text: line, size: 24, color: P.metaColor,
        font: { ascii: "Arial", eastAsia: "Microsoft YaHei" } })],
    }));
  }
  children.push(new Paragraph({ spacing: { before: bottomSpacing } }));
  children.push(new Paragraph({
    indent: { left: padL, right: padR },
    border: { top: { style: BorderStyle.SINGLE, size: 2, color: P.accent, space: 8 } },
    spacing: { before: 200 },
    children: [
      new TextRun({ text: cfg.footerLeft, size: 16, color: P.footerColor, font: { ascii: "Arial" } }),
      new TextRun({ text: "                                        " }),
      new TextRun({ text: cfg.footerRight, size: 16, color: P.footerColor, font: { ascii: "Arial" } }),
    ],
  }));
  return [new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    layout: TableLayoutType.FIXED, borders: allNoBorders,
    rows: [new TableRow({ height: { value: 16838, rule: "exact" },
      children: [new TableCell({ shading: { type: ShadingType.CLEAR, fill: P.bg },
        borders: noBorders, verticalAlign: "top", children })] })],
  })];
}

/* ── chart image ── */
const chartBuf = fs.readFileSync("/home/z/my-project/scripts/assets/p110_req_min.png");
const CHART_W = 560, CHART_H = Math.round(560 * (1200 / 2000));

/* ── body content ── */
const body = [];

/* 1. Executive summary */
body.push(h1("1. Executive Summary"));
body.push(pRuns([r("This forensic audit answers one question with repository evidence: "), b("which InspireTrade backend code consumes the most Vercel Fluid Active CPU"), r(", and what can be optimized safely. The audit is read-only; no source file, configuration item, environment variable, deployment or routing rule was changed, and nothing was pushed or deployed during the audit.")]));
body.push(pRuns([r("Three investigation tracks were executed against the repository at commit 85d932f (2026-12-06): (A) the market-data pipeline — "), b("/api/quotes"), r(", candle history, provider fallbacks and the client polling loops that drive it; (B) the trading engine — Prop Firm heartbeat, risk evaluation, account refresh, Firebase RTDB/Firestore operations, leaderboard queries and background tasks; (C) a complete inventory of client-initiated recurring requests with exact intervals, used to compute theoretical request volumes at 1, 100, 1,000 and 10,000 active users.")]));
body.push(pRuns([r("The single most important structural finding: "), b("the platform runs a self-continuing serverless cron chain"), r(" (runTradingCron, api/_src/trading/cron.ts:96-268) that re-invokes itself approximately every 45-90 seconds around the clock, sweeps collection groups of all positions, orders and accounts, and executes a full risk-evaluation transaction per account — and every client heartbeat re-seeds this chain. Combined with a per-client heartbeat that keeps running until sign-off (12 requests per minute per signed-in session) and per-chart 2-second polls that each trigger a Firestore-style RTDB transaction and full-array processing server-side, the workload profile is "), b("high request volume multiplied by per-request over-computation"), r(".")]));
body.push(p("No Vercel dashboard access was available to this audit, so no platform-reported CPU-milliseconds figure is cited anywhere in this document; Part 1 states exactly what is missing and how to obtain it. Every finding in Parts 2-6 carries an evidence label: MEASURED (directly verified in code, with file and line references) or ESTIMATE (arithmetic or volume reasoning built on measured code facts)."));

/* 2. Scope & method */
body.push(h1("2. Scope, Method and Evidence Classification"));
body.push(h2("2.1 What was audited and how"));
body.push(p("The audit covered the full API surface (api/_src TypeScript sources and the compiled api/*.js dispatchers they deploy to), the vercel.json routing and cron configuration, the React client (client/src) polling loops, and the Firebase access patterns of both sides. Each candidate hotspot was traced end to end: the exact handler, its per-call Firebase reads and writes, the data volume it processes, whether it caches or recomputes, and the client-side interval that triggers it."));
body.push(p("Three constraints from the audit brief were enforced throughout. First, audit only: the working tree, Firebase rules, Vercel settings and environment variables are untouched, verified by a clean git status at the end of the investigation. Second, no Vercel usage metric is claimed: the sandbox has no authenticated Vercel CLI (vercel whoami is not signed in), so Part 1 is an explicit availability statement rather than invented numbers. Third, the Prop Firm risk engine is reported as-is; its cadence and reliability characteristics are described, never judged or weakened in this phase."));
body.push(h2("2.2 Evidence labels used in this report"));
body.push(pRuns([b("MEASURED"), r(" — a fact read directly from the code and reproducible by opening the cited file and line; includes all file:line references, intervals, cache TTLs, loop structures and Firebase operation types. "), b("ESTIMATE"), r(" — an arithmetic consequence of measured facts (requests per minute, payload sizes, scaling totals) or a stated assumption; every estimate names its inputs. CPU-risk classes (CRITICAL / HIGH / MEDIUM / LOW) are ordinal judgments from mechanism times frequency, not measured CPU-milliseconds; only Vercel Observability can rank the routes by real CPU time, and Section 3 explains how to obtain that ranking.")]));

/* 3. Part 1 */
body.push(h1("3. Part 1 — Vercel Platform Metrics: Availability Statement"));
body.push(pRuns([b("Vercel dashboard access was NOT available to this audit"), r(" — no authenticated Vercel CLI session and no token exists in the audit environment. In line with the audit rules, no Fluid Active CPU number, no function-level CPU duration and no 30-day usage series is cited, inferred or invented in this report.")]));
body.push(p("The following data would upgrade every risk class in Part 4 from ordinal to measured, and can be obtained in minutes by the site owner: (a) Vercel dashboard, project InspireTrade, tab Observability → Functions: CPU duration (p50/p99) and invocations per route over the last 30 days; (b) the same view filtered to api/trading.js, api/quotes.js and api/alerts-cron.js, which are the three compiled functions this audit identifies as the likely top consumers; (c) an export or screenshot of unusual CPU spike periods, to correlate with the always-on cron chain hypothesis; (d) optionally, Vercel Log Drains to Firestore or a log service for per-invocation CPU attribution. Once available, the ranking table in Part 4 should be re-sorted by measured CPU per day — the audit predicts the order will hold, but the prediction is explicitly not a measurement."));

/* 4. Part 2A — market data */
body.push(h1("4. Part 2A — Market-Data Pipeline Findings"));
body.push(h2("4.1 /api/quotes: the single candle endpoint"));
body.push(pRuns([r("All candle history flows through "), b("/api/quotes"), r(" (api/_src/quotes.ts, single default handler at line 409; compiled api/quotes.js, maxDuration 60 per vercel.json:37-38). There is no separate /api/ohlc route — a prior assumption that one exists was disproved by grep. requireUser(req) at line 410 runs on every request before action dispatch, and "), b("rate-limit.ts is not used anywhere in quotes.ts"), r(" (it is imported only by trading and alerts-cron), so the route has no per-user request ceiling.")]));
body.push(p("Every response carries Cache-Control edge headers, but they are dead in practice: the client's authedFetch always sends an Authorization header, and Vercel never edge-caches authenticated responses — a fact the codebase itself documents in a comment at quotes.ts:114-126. Server-side in-memory caches exist per warm instance: barsCache 12 s fresh / 60 s stale with in-flight coalescing (lines 127-154), batchCache 30 s / 120 s, binKlineCache 20 s, spotCache 30 s, fxLiveCache 60 s. Cold starts bypass all of them."));
body.push(cap(1, "Heaviest /api/quotes actions (MEASURED: quotes.ts line references; frequency from client intervals)"));
body.push(tbl(
  ["Action / path", "Trigger and frequency", "Per-request work", "Cache"],
  [
    ["single symbol (no action)", "2 s per open forex M1 chart; 10 s indices", "filterClosedCandles over full ~7,200-bar array (2020), copy-on-write slice (2036), TrueFX fetch, ONE RTDB transaction per tick via recordFxLiveBids (2033/2043)", "barsCache 12 s; tail repaint bypasses it (2003-2046)"],
    ["hist-range (1112-1122)", "metals resync every 30 s; chart deepen; scroll-back", "readShards parses every row of every day shard in window (hist.ts:175-196); no server cache", "none server-side"],
    ["spot-history (504-552)", "metals charts: full read / 5 min, tail / 30 s", "tf=60: reads spotTicks store up to ~90k keys (516) unless from= tail; tf>60: aggregateBars folds the FULL store per request (545)", "client TTLs only"],
    ["spot-record POST (667-742)", "every 20 s per client", "up to 4 records x 40 candles, per-minute RTDB transactions (729)", "none"],
    ["backfill-fx / metals / deep POST", "any signed-in user; 2-10 min cooldowns", "Dukascopy day walks up to 45 s wall-clock, LZMA decode, 2,000-key chunked writes", "none — abuse-reachable"],
    ["levels (leaderboard, trading.js)", "leaderboard page 60 s; dashboard on focus", "FULL RTDB economy node read + FULL usernames node read per call (index.ts:432, 445)", "dead s-maxage (authed)"],
  ],
  [18, 24, 40, 18]
));
body.push(h2("4.2 The 2-second forex poll path (highest-frequency server work)"));
body.push(pRuns([r("Each open forex M1 chart polls "), b("GET /api/quotes every 2,000 ms"), r(" (client/src/lib/market-data.ts:750; the in-flight guard and refcounted teardown are at 732 and 865-884). On the server, even a cache-hit response runs the per-request tail path: filterClosedCandles over the full bars array, a copy-on-write slice, a TrueFX fetch with a 2 s module TTL, and "), b("one RTDB transaction write per tick"), r(" (recordFxLiveBids, quotes.ts:287-347 with a 5% probabilistic prune at 340-344). Every 12 s the cache builder re-runs fromFxStore, which reads ~7,200 fxBars keys plus the fxLiveMinutes subtree (up to 4,320 keys) through roughly six O(n) passes: minuteIslandFilter, validateBars, alignAndDedupe, repairOutlierExtremes, staleRunFilter, filterClosedCandles, then aggregateBars. The response is a 5-day, 1-minute series of roughly 7,200 bars — on the order of 0.5-1 MB of JSON per response (ESTIMATE from bar count; path MEASURED).")]));
body.push(h2("4.3 Historical candle processing and the metals resync amplifier"));
body.push(pRuns([r("The metals resync is the heaviest single per-call path found. Every open XAUUSD/XAGUSD chart runs loadRecordedSpot every 30 s (market-data.ts:851-861), which unconditionally calls deepenSpotHistory (line 1049) → fetchHistRange(symbol, 1m, now−200d, now). fetchHistRange has "), b("no client TTL for non-empty results"), r(" — histEmptyAt caches only empty windows (market-data.ts:465, 492) — so every 30 seconds the server re-reads and row-parses up to 200 day shards, on the order of 288,000 rows (ESTIMATE: 200 shards x ~1,440 rows), with zero server-side cache. On top of it, hourly-and-daily metals charts trigger spot-history with tf=3600/86400 every 2-10 minutes, each folding the full ~90k-row spotTicks store server-side (quotes.ts:545).")]));
body.push(h2("4.4 foldTrueFxMinute and dead code"));
body.push(pRuns([r("The audit brief asked specifically about Yahoo-tail merging and "), b("foldTrueFxMinute"), r(". Measured result: "), b("no function named foldTrueFxMinute exists anywhere"), r(" in api/_src, client/src, shared or scripts (grep: zero hits). The TrueFX minute fold lives server-side as recordFxLiveBids (quotes.ts:287-347) and is incremental per tick — no route re-folds the whole TrueFX history. Client-side folding exists only for metals (recordSpot, market-data.ts:1607-1635, folding gold-api ticks into local minute candles). Two genuinely dead code paths were identified: fetchWatchlistQuotes (market-data.ts:2001-2035) has no callers, and the anonymous batch symbols endpoint in quotes.ts (1433-1509) has no client callers.")]));
body.push(h2("4.5 The 45-second snapshot fan-out"));
body.push(p("Each terminal page with watchlist/explorer/info panels mounted runs fetchQuotesSnapshot every 45 s (quotes-context.tsx:15, 54; market-data.ts:2078-2158). One tick fires 14 parallel Vercel requests in Promise.all: one Binance ticker plus twelve /api/quotes range=1mo interval=1d calls (one per non-Binance catalog instrument) and two hist-range calls for the metals instruments. All fire from every terminal tab simultaneously; the interval is a raw setInterval, so background throttling mitigates but does not stop it."));

/* 5. Part 2B — trading engine */
body.push(h1("5. Part 2B — Trading Engine, Firebase and Background Tasks"));
body.push(h2("5.1 The heartbeat: evaluate + accounts every 10 seconds, per signed-in client"));
body.push(pRuns([r("The client heartbeat (client/src/hooks/use-trading.ts:90-100) is a singleton setInterval firing every 10,000 ms: each tick calls "), b("POST trading?action=evaluate"), r(" then "), b("GET trading?action=accounts"), r(" — two API requests per tick, 12 per minute. The tick skips when document.hidden, but the interval itself is started at setUser (use-trading.ts:107-119) and "), b("nothing stops it on unmount"), r(" — any visit to Terminal or Prop Firm leaves the 12 req/min loop running for the whole signed-in session until sign-out; AccountRenameDialog alone starts it because it mounts useTrading unconditionally on PropFirmPage (PropFirmPage.tsx:330) and TerminalPage (629).")]));
body.push(pRuns([r("Server-side, each evaluate (store.ts:1138-1157) runs a Firestore transaction: account doc + "), b("full positions collection read + full orders collection read"), r(" (txGetState, 1160-1176), getPlatformSettings (60 s instance cache, platform.ts:71-88), provider quote fetches from the in-memory price cache (CRYPTO_TTL 3 s, SPOT_TTL 5 s, YAHOO_TTL 45 s, prices.ts:29-31), the pure evaluatePropRules risk engine (shared/trading-engine.ts:548-659), and persistAccountTx (562-590) — a ~20-field full account-doc update that fires on nearly every tick for any account with floating P/L, because the skip window in metricsWriteSkippable (trading-engine.ts:209-229) is only 60 seconds. Each accounts call (store.ts:851-903) adds 1 + 3N Firestore reads (account doc, positions, orders per account) executed "), b("sequentially"), r(" with no server-side caching, and ships every position, order and quote in the response.")]));
body.push(h2("5.2 The self-continuing trading cron chain (top structural finding)"));
body.push(pRuns([r("vercel.json schedules exactly ONE cron — GET /api/alerts-cron daily at 06:00 UTC — but the trading sweep does not depend on it. "), b("runTradingCron (api/_src/trading/cron.ts:96-268) leases platformMonitoring/tradingCron, sweeps collectionGroup(positions).limit(300), collectionGroup(orders).limit(300) and collectionGroup(accounts).limit(400)"), r(" (155-166; plain enumeration with in-memory filtering, no status where-clause — the index exemptions are documented at 146-153), executes a full store.evaluate transaction per target account (194-214), then fireChainHop (52-67) re-invokes itself. Completed passes reset cursors to null (164, 218-219), so the next hop re-sweeps the whole platform from the start, on a ~45-second duty cycle, indefinitely. The chain is re-seeded by the daily cron floor AND by every user heartbeat through kickCronChainIfStale (trading/index.ts:245-249, stale threshold 90 s, module-throttled to one check per 30 s per instance). The per-hop budget is 45 s of wall-clock with a 90 s lease (cron.ts:40-44).")]));
body.push(p("The measured structure means platform-wide cost scales with total account count around the clock, independent of user activity (ESTIMATE on totals; structure MEASURED). This audit does not judge the risk-engine cadence per the brief; it notes only that the chain's cursor-reset-to-null behavior makes each pass redundant with the previous one unless state changed, which is an optimization opportunity, not a safety defect."));
body.push(h2("5.3 Leaderboard and user-wide full-node reads"));
body.push(p("The levels handler (trading/index.ts:426-453) reads the ENTIRE RTDB economy node (432) and the ENTIRE usernames node (445) per request, then sorts in memory for the top 50. trading?action=leaderboard (leaderboard.ts:72-163) adds a 2,000-row leaderboardLog query, per-trader account-doc reads via nested Promise.all (108-110), a second full usernames read via traderNames (50-60, 143), and an opportunistic prune (second query + batch delete) on EVERY call (136-141). The s-maxage=60 header is dead for authed requests. Client amplifiers: LeaderboardPanel refetches every 60 s (LeaderboardPanel.tsx:30-39); useGlobalStats reads the FULL siteStats/users node every 20 s directly from RTDB (use-trades.ts:187-216 — direct client-to-Firebase traffic, no Vercel CPU but heavy RTDB egress); useLeaderboard (use-premium.ts:103-142) adds an N+1 per-user profile read every 60 s."));
body.push(h2("5.4 Wallet, journal, news and remaining pollers"));
body.push(p("Payments are webhook-exclusive by design: /api/wallet?action=pay-webhook verifies an HMAC over the raw body and settles idempotently (wallet/index.ts:141-152; settleClaim transaction) — event-driven only, no polling, LOW CPU risk. The journal sync polls trading?action=history&limit=200 every 15 s but only for CHALLENGE accounts (PropJournalSync.tsx:23-36, mounted at TerminalPage.tsx:105). News endpoints are well-cached server-side (feeds 5 min, translations 6 h, calendar 10 min) and the global news poll runs at just 1.33 req/min. Crypto charts use a Binance WebSocket with a 2 s REST safety poll only when the stream is stale; the 1 s gold/biquote spot poll goes direct to third-party hosts and costs Vercel nothing. Server quote polls run at 3 s per distinct symbol on the terminal page (use-server-quote.ts:82)."));

/* 6. Part 3 — volume matrix */
body.push(h1("6. Part 3 — Request-Volume Matrix and Scaling Arithmetic"));
body.push(h2("6.1 Measured client loops and their intervals"));
body.push(cap(2, "Client-initiated Vercel API loops (MEASURED intervals from cited files; req/min ESTIMATE)"));
body.push(tbl(
  ["Loop", "Client file:line", "Interval", "Req/min"],
  [
    ["Heartbeat evaluate + accounts (2 req/tick)", "use-trading.ts:90-100; trading-api.ts:175, 226", "10 s, until sign-out", "12.0"],
    ["Forex chart poll (per M1 chart)", "market-data.ts:750, 629", "2 s", "30.0"],
    ["Server quote poll (per distinct symbol)", "use-server-quote.ts:82", "3 s", "20.0"],
    ["Quotes snapshot fan-out (14 req/tick)", "quotes-context.tsx:15,54; market-data.ts:2078-2158", "45 s", "18.7"],
    ["Journal history (CHALLENGE only)", "PropJournalSync.tsx:27-33", "15 s", "4.0"],
    ["Spot recorder flush", "market-data.ts:1657-1660", "20 s", "3.0"],
    ["Metals spot-history resync (per chart)", "market-data.ts:851-861, 922", "30 s", "2.0"],
    ["News (global, cached server-side)", "AlertsEngine.tsx:54-60", "45 s", "1.33"],
  ],
  [34, 34, 14, 18]
));
body.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 200, after: 40 },
  children: [new ImageRun({ data: chartBuf, transformation: { width: CHART_W, height: CHART_H }, type: "png" })] }));
body.push(figCap(1, "Vercel API requests per minute by client loop, active terminal user (ESTIMATE from measured intervals)"));
body.push(h2("6.2 Per-user totals and scale arithmetic"));
body.push(pRuns([r("Active terminal user (one forex M1 chart, ticket and info panels, watchlist): "), b(`${ACTIVE_REQ_MIN.toFixed(1)} Vercel requests per minute`), r(" tab-visible (12 heartbeat + 20 quote + 30 chart + 18.7 snapshot + 1.33 news), up to ~86 with a CHALLENGE journal. Idle dashboard user: ~1.3 req/min (news only) — everything else on the dashboard is direct RTDB or mount-only. Scaling below uses the stated assumption of "), b(`${ACTIVE_HOURS} active-equivalent hours per day`), r(" per active terminal user (background tabs are throttled); the 24-hour worst case is 118,080 requests/day per user and is shown for completeness only.")]));
body.push(cap(3, `Theoretical request volume by user count (ESTIMATE: measured intervals x ${ACTIVE_HOURS}h active day)`));
body.push(tbl(
  ["Active terminal users", "Requests/min", "Requests/day (8h active)", "24h worst case/day"],
  scales.map((s) => [s.n.toLocaleString("en-US"), s.perMin.toLocaleString("en-US"), s.perDay.toLocaleString("en-US"), Math.round(ACTIVE_REQ_MIN * 1440 * s.n).toLocaleString("en-US")]),
  [28, 24, 26, 22]
));
body.push(p("These are request volumes, not CPU measurements. They matter because Fluid Active CPU is billed per executed CPU-ms: at 1,000 daily active terminal users the platform would serve on the order of 39 million requests per day under the stated assumptions, and the per-request cost of the heartbeat (a Firestore transaction plus 1+3N reads), the 2 s poll (full-array passes plus an RTDB transaction per tick) and the metals resync (up to ~288k rows parsed) would multiply directly into CPU-hours. The velocity of growth is the risk: multi-chart grids add 30 req/min per additional forex chart and 20 req/min per additional quoted symbol, linearly."));

/* 7. Part 4 — ranking */
body.push(h1("7. Part 4 — CPU Consumption Ranking"));
body.push(p("The table ranks consumers by mechanism cost multiplied by triggering frequency, using measured code facts. Confidence reflects how directly the evidence supports the ranking (High = structure and frequency both measured; Medium = one of the two estimated). The top five are marked; none of the classes depends on an invented CPU number."));
body.push(cap(4, "Ranked CPU consumers (evidence: MEASURED code facts; risk classes are ordinal judgments)"));
body.push(tbl(
  ["#", "Route / function", "Evidence (file:line)", "Risk", "Conf.", "Recommended action"],
  [
    ["1", "Self-continuing trading cron chain (runTradingCron + fireChainHop + heartbeat kicks)", "api/_src/trading/cron.ts:96-268, 52-67, 40-44; trading/index.ts:245-249; vercel.json (1 cron)", "CRITICAL", "High", "Incremental cursors + idle backoff; never reduce per-account check cadence without a risk analysis"],
    ["2", "Heartbeat loop: evaluate + accounts (12 req/min/user, runs until sign-out)", "use-trading.ts:90-100, 107-119; store.ts:1138-1157, 851-903; metricsWriteSkippable 60 s window", "CRITICAL", "High", "Merge evaluate+accounts into one response; lifecycle stop when no trading surface is mounted"],
    ["3", "2 s forex poll per-request server work (+RTDB transaction per tick)", "quotes.ts:2003-2046, 287-347; market-data.ts:750", "HIGH", "High", "Gate per-tick RTDB write behind the 12 s cache builder; rate-limit /api/quotes"],
    ["4", "Metals resync: 200-day hist-range re-parse every 30 s per chart", "market-data.ts:851-861, 1049, 465/492; hist.ts:175-196; quotes.ts:1112-1122", "HIGH", "High", "TTL non-empty hist-range results client-side; short server LRU on parsed shards"],
    ["5", "Leaderboard full-node reads (economy + usernames) + per-call prune", "trading/index.ts:426-453; leaderboard.ts:72-163; LeaderboardPanel.tsx:30-39", "HIGH", "High", "Materialize top-50 snapshot; move prune to a daily job"],
    ["6", "45 s snapshot fan-out (14 parallel requests per tick)", "quotes-context.tsx:15,54; market-data.ts:2078-2158", "MEDIUM", "High", "Single batched endpoint returning all 14 instruments"],
    ["7", "spot-history tf>60 full-store re-fold per request", "quotes.ts:504-552 (545)", "MEDIUM", "High", "Cache folded tf layers with measured-change invalidation"],
    ["8", "User-reachable backfill actions (backfill-fx/metals/deep)", "quotes.ts:758-893, 902-970, 1063-1084; rate-limit absent", "MEDIUM", "High", "Restrict to admin/CRON_SECRET; keep user cooldowns"],
    ["9", "Journal history 200-row query every 15 s (CHALLENGE)", "PropJournalSync.tsx:23-36; store.ts:905-908", "LOW", "High", "Delta polling since last closedAt; lengthen interval"],
    ["10", "News / econ calendar (cached 5-10 min server-side)", "api/_src/news/index.ts:194-516; AlertsEngine.tsx:54-60", "LOW", "High", "No action needed beyond header hygiene"],
  ],
  [5, 23, 26, 13, 8, 25]
));
body.push(pRuns([b("Top five potential consumers: "), r("the cron chain, the heartbeat loop, the 2 s forex poll path, the metals resync, and the leaderboard full-node reads. Everything below rank 5 is either well-cached, event-driven or low-frequency: wallet/payments webhooks are event-only (LOW), crypto charts ride the Binance WebSocket with a stale-guard REST poll (LOW on Vercel), and news is cached (LOW).")]));

/* 8. Part 5 — optimizations */
body.push(h1("8. Part 5 — Safe Optimization Opportunities (Top 5)"));
body.push(h2("8.1 Cron chain: replace full re-sweeps with incremental cursors"));
body.push(p("Safest optimization: persist the sweep cursor across hops (account id + lastEvaluatedAt) and skip accounts already evaluated within the chain's own period, instead of resetting cursors to null on every completed pass; add idle backoff so a platform with no account-state changes stretches the hop interval gradually. Potential reduction: platform-wide evaluate transactions are the dominant chain cost, and deduplicating redundant passes plausibly removes the majority of chain CPU when activity is low (ESTIMATE — no measured baseline). Side effects: none on check quality if the skip window is kept at or below the chain's intended evaluation period; the risk engine still runs for every account whose state changed, and stop-out/SL/TP handling is untouched. Requires backend only. Per the audit brief this is NOT a frequency reduction for risk checks — the per-account cadence is preserved; it is the elimination of duplicate sweeps."));
body.push(h2("8.2 Heartbeat: one round trip instead of two, with a real lifecycle"));
body.push(p("Safest optimization: return the accounts payload inside the evaluate response (or vice versa) so each 10 s tick makes one request instead of two, and stop the interval when no trading surface is mounted (restart on mount, as AccountRenameDialog already demonstrates the mount points). Potential reduction: halves heartbeat request count — 6 of 12 req/min per session — and each avoided accounts call saves 1+3N Firestore reads (ESTIMATE from measured read counts). Side effects: response grows by the accounts payload (KB-scale); the risk evaluation itself is byte-identical, so Prop Firm enforcement is untouched. Requires backend plus a small client change (use-trading.ts tick body)."));
body.push(h2("8.3 Forex 2 s poll: stop per-tick RTDB transactions on cache hits"));
body.push(p("Safest optimization: execute recordFxLiveBids only inside the 12 s cache-builder path (or when a new minute bucket starts), not on every per-request tail repaint; add the existing rate-limit.ts to /api/quotes per user. Potential reduction: at 30 requests/min per chart the per-tick transaction and full-array filterClosedCandles pass are the route's dominant repeated CPU (MEASURED structure; reduction ESTIMATE). Side effects: fxLive minute-tick granularity becomes the cache interval (12 s) — recorder and alert tolerance must be verified before shipping, since live-bid recording feeds session/band gates. Backend only."));
body.push(h2("8.4 Metals resync: TTL non-empty history and cache parsed shards"));
body.push(p("Safest optimization: extend the client-side hist-range cache to non-empty results (e.g. 10 minutes for closed past windows — deep history is immutable past data, so staleness only affects the newest bars, which the 30 s spot-history tail already covers), widen deepenSpotHistory from every-30 s to a slower cadence, and add a short server-side LRU over readShards output. Potential reduction: removes up to ~288k-row parses every 30 s per open metals chart, the heaviest single per-call path found (MEASURED path; reduction ESTIMATE). Side effects: a newly backfilled day may appear on the chart up to the TTL late — acceptable for closed historical bars; live tail is unaffected. Requires both sides (client TTL + server LRU), no trading logic."));
body.push(h2("8.5 Leaderboard: materialize the top-50 snapshot"));
body.push(p("Safest optimization: compute the top-50 (from economy + usernames) into a compact RTDB/Firestore snapshot node — refreshed by the existing cron chain floor or on-write — and serve /api/leaderboard from it; move the per-call prune into the daily cron; on the client, raise useGlobalStats from 20 s to 60 s or switch to a shallow ordered query. Potential reduction: eliminates two full-node reads and a 2,000-row query plus per-trader reads per request (MEASURED per-call structure; reduction ESTIMATE scales with request frequency). Side effects: ranking staleness up to the refresh interval (minutes) — visually acceptable for leaderboards; the legacy client-side N+1 read should follow. Both sides, none in the risk engine."));

/* 9. Part 6 — conclusions */
body.push(h1("9. Part 6 — Final Conclusions"));
body.push(pRuns([b("1. Single biggest suspected source of Fluid Active CPU: "), r("the self-continuing trading cron chain (runTradingCron). It is the only always-on, platform-wide compute loop: every ~45-90 s it pays a lease transaction, hundreds of collection-group reads, and a full risk-evaluation transaction per account, then re-fires itself — and every user heartbeat re-seeds it. Structure MEASURED; platform CPU share is an ESTIMATE pending Vercel metrics.")]));
body.push(pRuns([b("2. Next four biggest sources: "), r("(2) the per-session heartbeat (evaluate + accounts, 12 req/min, running until sign-out with sequential 1+3N Firestore reads per accounts call); (3) the 2 s forex poll server path (full-array passes + one RTDB transaction per tick per open chart); (4) the metals resync (200-day hist-range re-parse every 30 s per chart, no cache); (5) leaderboard full-node reads amplified by 60 s client refetches.")]));
body.push(pRuns([b("3. Is /api/quotes actually a major CPU risk? "), r("Yes — but with precision: the provider fetches themselves are I/O wait, which Fluid does not bill as Active CPU. The route's CPU risk lives in three measured mechanisms: per-tick full-array processing plus an RTDB transaction on the 2 s path; full-window shard parsing on hist-range; and full-store folds on spot-history tf>60. The absence of rate limiting and the dead edge-cache headers make the exposure multiplicative rather than linear.")]));
body.push(pRuns([b("4. Excessive computation, excessive volume, or both? "), r("Both, multiplicatively. The volume layer (12 req/min heartbeat per session that never stops, 14-request snapshot fan-outs, 30 req/min chart polls) multiplies the computation layer (transactions over full collections, full-array passes, full-node reads, full re-sweeps). Optimizing only one layer leaves the other holding the cost — the safe sequence is volume lifecycle first (heartbeat stop, merged round trip), then per-request deduplication (cursors, TTLs, snapshots).")]));
body.push(pRuns([b("5. Optimizations without touching the Prop Firm engine: "), r("all five in Part 5 except none — heartbeat merging and cron incremental cursors preserve the evaluate transaction byte-for-byte and the per-account cadence; quotes TTLs, rate limits, leaderboard materialization and snapshot batching sit entirely outside the risk engine. Per the brief, no reduction of risk-check frequency is recommended anywhere without a dedicated safety analysis.")]));
body.push(pRuns([b("6. Can the platform safely remain on Vercel Hobby temporarily? "), r("This cannot be answered responsibly without the dashboard data this audit lacked (Part 1). The measured request-volume arithmetic gives the decision boundary: an active terminal user generates on the order of 82 requests/minute, so even tens of concurrent active users translate to millions of authenticated requests per month plus their CPU — the owner should pull the Observability numbers first, then decide against the actual Fluid line item. Nothing in this audit indicates a change of platform is required; the identified optimizations are Vercel-native.")]));
body.push(pRuns([b("7. First optimizations for 1,000-10,000 daily active users: "), r("in order: (a) heartbeat lifecycle + merged round trip (removes the largest per-user fixed cost); (b) cron incremental cursors with idle backoff (removes redundant platform sweeps); (c) leaderboard and siteStats materialization (removes full-node reads that grow with user count); (d) delta protocols and short server caches for quotes and hist-range (converts full-history responses into tails); (e) only then, revisit the PHASE 109 Cloudflare Workers plan for the CPU-heavy market-data transforms — the measured 2 s poll and fold paths are exactly the separable candidates it identified.")]));

/* 10. Appendix */
body.push(h1("10. Appendix A — Evidence Classification Map"));
body.push(cap(5, "Separation of evidence classes per the audit brief"));
body.push(tbl(
  ["Class", "Content", "Where in this report"],
  [
    ["A. Verified Vercel dashboard metrics", "NONE — dashboard access unavailable (no authenticated CLI/token); nothing cited or inferred", "Section 3 (availability statement + how to obtain)"],
    ["B. Verified repository findings", "All file:line references, intervals, cache TTLs, loop structures, Firebase operation types, dead code, missing rate limits", "Sections 4 and 5 (MEASURED labels)"],
    ["C. Theoretical estimates", "Requests/min per loop and per user archetype; scaling at 1/100/1,000/10,000 users; payload sizes; platform-wide sweep totals", "Section 6 (inputs stated; arithmetic computed in the audit workspace)"],
    ["D. Recommendations", "Ranked table actions; top-5 safe optimizations with side effects and scope; conclusions 1-7", "Sections 7, 8, 9"],
  ],
  [22, 46, 32]
));
body.push(p("Audit boundary statement: this document reflects the repository state at commit 85d932f (2026-12-06). The audit changed no files, no Firebase or Vercel configuration, no environment variables; nothing was pushed or deployed as part of the audit itself. The two UI fixes delivered alongside this audit in the same working session (shift-snap drawing fix, partner-form layout) were committed separately before the audit began and are outside its scope."));

/* ── document assembly ── */
const pgSize = { width: 11906, height: 16838 };
const pgMargin = { top: 1440, bottom: 1440, left: 1701, right: 1417 };
const footerArabic = new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER,
  children: [new TextRun({ children: [PageNumber.CURRENT], size: 18, color: "808080", font: FONT })] })] });
const headerBody = new Header({ children: [new Paragraph({ alignment: AlignmentType.CENTER,
  children: [new TextRun({ text: "PHASE 110 — Vercel Fluid Active CPU Forensic Audit", size: 18, color: "808080", font: FONT })] })] });

const doc = new Document({
  styles: { default: { document: {
    run: { font: FONT, size: 24, color: "000000" },
    paragraph: { spacing: { line: 312 } },
  } } },
  features: { updateFields: true },
  sections: [
    { properties: { page: { size: pgSize, margin: { top: 0, bottom: 0, left: 0, right: 0 } } },
      children: buildCoverR1({
        title: "Vercel Fluid Active CPU Forensic Audit",
        subtitle: "InspireTrade — repository-backed investigation of API, polling and background CPU consumption",
        englishLabel: "PHASE 110 FORENSIC AUDIT",
        metaLines: [
          "Project: InspireTrade (https://inspiretrade.site)",
          "Repository: DeeYoRcee/inspiretrade — commit 85d932f",
          "Audit mode: read-only; no code, config or deployment changes",
          "Date: 2026-12-06",
        ],
        footerLeft: "InspireTrade Engineering",
        footerRight: "2026-12-06",
        palette: COVER,
      }) },
    { properties: { type: SectionType.NEXT_PAGE, page: { size: pgSize, margin: pgMargin } },
      children: [
        new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 480, after: 360 },
          children: [new TextRun({ text: "Table of Contents", bold: true, size: 32, color: HEAD_COLOR, font: FONT })] }),
        new TableOfContents("Table of Contents", { hyperlink: true, headingStyleRange: "1-3" }),
        new Paragraph({ spacing: { before: 200 },
          children: [new TextRun({ text: "Note: This Table of Contents is generated via field codes. To ensure page number accuracy after editing, please right-click the TOC and select \"Update Field.\"",
            italics: true, size: 18, color: "888888", font: FONT })] }),
        // no trailing PageBreak: Section 3 uses SectionType.NEXT_PAGE — a
        // PageBreak + section break would create a blank page (postcheck rule)
      ] },
    { properties: { type: SectionType.NEXT_PAGE,
        page: { size: pgSize, margin: pgMargin, pageNumbers: { start: 1, formatType: NumberFormat.DECIMAL } } },
      headers: { default: headerBody },
      footers: { default: footerArabic },
      children: body },
  ],
});

Packer.toBuffer(doc).then((buf) => {
  fs.writeFileSync("/home/z/my-project/download/PHASE110-CPU-Forensic-Audit.docx", buf);
  console.log("docx written:", buf.length, "bytes");
});
