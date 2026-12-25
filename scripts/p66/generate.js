/* PHASE 66 — XAUUSD technical audit report (Uzbek). Audit-only report, no code changes. */
const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell,
  PageBreak, Header, Footer, PageNumber, NumberFormat, SectionType,
  AlignmentType, HeadingLevel, WidthType, BorderStyle, ShadingType,
  TableLayoutType, LevelFormat, TableOfContents,
} = require("docx");
const fs = require("fs");

// ── Palette: IG-1 Ink Gold (finance) ──
const P = {
  bg: "1A1A1A", accent: "C9A84C",
  cover: { titleColor: "FFFFFF", subtitleColor: "B0B8C0", metaColor: "90989F", footerColor: "687078" },
  table: { headerBg: "C9A84C", headerText: "1A1A1A", innerLine: "DDD5C0", surface: "F5F2E8" },
};
const NB = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
const noBorders = { top: NB, bottom: NB, left: NB, right: NB };
const allNoBorders = { top: NB, bottom: NB, left: NB, right: NB, insideHorizontal: NB, insideVertical: NB };

// ── Cover layout helpers (design-system) ──
function splitTitleLines(title, charsPerLine) {
  if (title.length <= charsPerLine) return [title];
  const breakAfter = new Set([..."，。、；：！？", ..."-_—–·/", ..." \t"]);
  const lines = []; let remaining = title;
  while (remaining.length > charsPerLine) {
    let breakAt = -1;
    for (let i = charsPerLine; i >= Math.floor(charsPerLine * 0.6); i--) {
      if (i < remaining.length && breakAfter.has(remaining[i - 1])) { breakAt = i; break; }
    }
    if (breakAt === -1) {
      const limit = Math.min(remaining.length, Math.ceil(charsPerLine * 1.3));
      for (let i = charsPerLine + 1; i < limit; i++) {
        if (breakAfter.has(remaining[i - 1])) { breakAt = i; break; }
      }
    }
    if (breakAt === -1) breakAt = charsPerLine;
    lines.push(remaining.slice(0, breakAt).trim());
    remaining = remaining.slice(breakAt).trim();
  }
  if (remaining) lines.push(remaining);
  if (lines.length > 1 && lines[lines.length - 1].length <= 2) {
    const last = lines.pop(); lines[lines.length - 1] += last;
  }
  return lines;
}
function calcTitleLayout(title, maxWidthTwips, preferredPt = 40, minPt = 24) {
  const charWidth = (pt) => pt * 11; // Latin-dominant title
  const charsPerLine = (pt) => Math.floor(maxWidthTwips / charWidth(pt));
  let titlePt = preferredPt, lines;
  while (titlePt >= minPt) {
    const cpl = charsPerLine(titlePt);
    if (cpl < 2) { titlePt -= 2; continue; }
    lines = splitTitleLines(title, cpl);
    if (lines.length <= 3) break;
    titlePt -= 2;
  }
  if (!lines || lines.length > 3) { lines = splitTitleLines(title, charsPerLine(minPt)); titlePt = minPt; }
  return { titlePt, titleLines: lines };
}
function calcCoverSpacing(params) {
  const { titleLineCount = 1, titlePt = 36, hasSubtitle = false, hasEnglishLabel = false,
    metaLineCount = 0, fixedHeight = 800, pageHeight = 16838 } = params;
  const SAFETY = 1200;
  const usableHeight = pageHeight - SAFETY;
  const titleHeight = titleLineCount * (titlePt * 23 + 200);
  const subtitleHeight = hasSubtitle ? (12 * 23 + 600) : 0;
  const englishLabelHeight = hasEnglishLabel ? (9 * 23 + 600) : 0;
  const metaHeight = metaLineCount * (10 * 23 + 100);
  const implicitParaHeight = 3 * 300;
  const contentHeight = titleHeight + subtitleHeight + englishLabelHeight + metaHeight + fixedHeight + implicitParaHeight;
  const remainingSpace = usableHeight - contentHeight;
  const safeRemaining = Math.max(remainingSpace, 400);
  const FOOTER_MIN = 800;
  const rawTop = Math.floor(safeRemaining * 0.45);
  const rawBottom = Math.floor(safeRemaining * 0.45);
  const bottomSpacing = Math.max(rawBottom, FOOTER_MIN);
  const topSpacing = Math.max(rawTop - Math.max(0, FOOTER_MIN - rawBottom), 400);
  return { topSpacing, bottomSpacing };
}

// ── Cover R1 ──
function buildCoverR1(config) {
  const C = config.palette;
  const padL = 1200, padR = 800;
  const availableWidth = 11906 - padL - padR - 300;
  const { titlePt, titleLines } = calcTitleLayout(config.title, availableWidth, 40, 24);
  const titleSize = titlePt * 2;
  const spacing = calcCoverSpacing({
    titleLineCount: titleLines.length, titlePt,
    hasSubtitle: !!config.subtitle, hasEnglishLabel: !!config.englishLabel,
    metaLineCount: (config.metaLines || []).length, fixedHeight: 400,
  });
  const accentLeft = { style: BorderStyle.SINGLE, size: 8, color: C.accent, space: 12 };
  const children = [];
  children.push(new Paragraph({ spacing: { before: spacing.topSpacing } }));
  if (config.englishLabel) {
    children.push(new Paragraph({
      indent: { left: padL, right: padR }, spacing: { after: 500 },
      border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: C.accent, space: 8 } },
      children: [new TextRun({ text: config.englishLabel.split("").join("  "), size: 18, color: C.accent,
        font: { ascii: "Calibri", eastAsia: "SimHei" }, characterSpacing: 40 })],
    }));
  }
  for (let i = 0; i < titleLines.length; i++) {
    children.push(new Paragraph({
      indent: { left: padL },
      spacing: { after: i < titleLines.length - 1 ? 100 : 300, line: Math.ceil(titlePt * 23), lineRule: "atLeast" },
      children: [new TextRun({ text: titleLines[i], size: titleSize, bold: true,
        color: C.cover.titleColor, font: { eastAsia: "SimHei", ascii: "Arial" } })],
    }));
  }
  if (config.subtitle) {
    children.push(new Paragraph({
      indent: { left: padL, right: padR }, spacing: { after: 800 },
      children: [new TextRun({ text: config.subtitle, size: 24, color: C.cover.subtitleColor,
        font: { eastAsia: "Microsoft YaHei", ascii: "Arial" } })],
    }));
  }
  for (const line of (config.metaLines || [])) {
    children.push(new Paragraph({
      indent: { left: padL + 200 }, spacing: { after: 80 },
      border: { left: accentLeft },
      children: [new TextRun({ text: line, size: 24, color: C.cover.metaColor,
        font: { eastAsia: "Microsoft YaHei", ascii: "Arial" } })],
    }));
  }
  children.push(new Paragraph({ spacing: { before: spacing.bottomSpacing } }));
  children.push(new Paragraph({
    indent: { left: padL, right: padR },
    border: { top: { style: BorderStyle.SINGLE, size: 2, color: C.accent, space: 8 } },
    spacing: { before: 200 },
    children: [
      new TextRun({ text: config.footerLeft || "", size: 16, color: C.cover.footerColor, font: { ascii: "Arial" } }),
      new TextRun({ text: "                                        " }),
      new TextRun({ text: config.footerRight || "", size: 16, color: C.cover.footerColor, font: { ascii: "Arial" } }),
    ],
  }));
  return [new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    layout: TableLayoutType.FIXED,
    borders: allNoBorders,
    rows: [new TableRow({
      height: { value: 16838, rule: "exact" },
      children: [new TableCell({
        shading: { type: ShadingType.CLEAR, fill: config.palette.bg }, borders: noBorders,
        children,
      })],
    })],
  })];
}

// ── Body helpers ──
const FONT_BODY = { ascii: "Times New Roman", eastAsia: "SimSun" };
const FONT_HEAD = { ascii: "Times New Roman", eastAsia: "SimHei" };
const FONT_CODE = { ascii: "Courier New", eastAsia: "SimSun" };

function h1(text) {
  return new Paragraph({
    heading: HeadingLevel.HEADING_1,
    spacing: { before: 360, after: 160, line: 380, lineRule: "atLeast" },
    children: [new TextRun({ text, bold: true, size: 32, color: "000000", font: FONT_HEAD })],
  });
}
function h2(text) {
  return new Paragraph({
    heading: HeadingLevel.HEADING_2,
    spacing: { before: 240, after: 120, line: 340, lineRule: "atLeast" },
    children: [new TextRun({ text, bold: true, size: 28, color: "000000", font: FONT_HEAD })],
  });
}
// paragraph from segments: string = normal text, {c: "..."} = code style
function para(segments, opts = {}) {
  const runs = (Array.isArray(segments) ? segments : [segments]).map((s) =>
    typeof s === "string"
      ? new TextRun({ text: s, size: 24, color: "000000", font: FONT_BODY })
      : new TextRun({ text: s.c, size: 21, color: "3A3A3A", font: FONT_CODE })
  );
  return new Paragraph({
    alignment: AlignmentType.JUSTIFIED,
    spacing: { line: 312, after: opts.after == null ? 120 : opts.after },
    children: runs,
  });
}
function note(text) { // italic gray inline note
  return new Paragraph({
    spacing: { line: 312, after: 120 }, indent: { left: 300 },
    children: [new TextRun({ text, italics: true, size: 21, color: "666666", font: FONT_BODY })],
  });
}
let tableCounter = 0;
function tbl(caption, headers, widths, rows) {
  tableCounter += 1;
  const capPara = new Paragraph({
    keepNext: true, spacing: { before: 160, after: 80, line: 312 },
    children: [new TextRun({ text: caption + " (" + tableCounter + "-jadval)", bold: true, size: 21, color: "000000", font: FONT_BODY })],
  });
  const headerRow = new TableRow({
    tableHeader: true, cantSplit: true,
    children: headers.map((text, i) => new TableCell({
      width: { size: widths[i], type: WidthType.PERCENTAGE },
      shading: { type: ShadingType.CLEAR, fill: P.table.headerBg },
      margins: { top: 60, bottom: 60, left: 100, right: 100 },
      children: [new Paragraph({ spacing: { line: 276 }, children: [new TextRun({ text, bold: true, size: 19, color: P.table.headerText, font: FONT_HEAD })] })],
    })),
  });
  const dataRows = rows.map((cells, r) => new TableRow({
    cantSplit: true,
    children: cells.map((cell, i) => new TableCell({
      width: { size: widths[i], type: WidthType.PERCENTAGE },
      shading: { type: ShadingType.CLEAR, fill: r % 2 === 0 ? P.table.surface : "FFFFFF" },
      margins: { top: 50, bottom: 50, left: 100, right: 100 },
      children: [new Paragraph({
        spacing: { line: 264 },
        children: (Array.isArray(cell) ? cell : [cell]).map((s) =>
          typeof s === "string"
            ? new TextRun({ text: s, size: 18, color: "000000", font: FONT_BODY })
            : new TextRun({ text: s.c, size: 16, color: "444444", font: FONT_CODE })
        ),
      })],
    })),
  }));
  const table = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    layout: TableLayoutType.FIXED,
    borders: {
      top: { style: BorderStyle.SINGLE, size: 4, color: P.accent },
      bottom: { style: BorderStyle.SINGLE, size: 4, color: P.accent },
      left: NB, right: NB,
      insideHorizontal: { style: BorderStyle.SINGLE, size: 1, color: P.table.innerLine },
      insideVertical: NB,
    },
    rows: [headerRow, ...dataRows],
  });
  return [capPara, table];
}
function numbered(refName, text) {
  return new Paragraph({
    numbering: { reference: refName, level: 0 },
    alignment: AlignmentType.JUSTIFIED,
    spacing: { line: 312, after: 100 },
    children: [new TextRun({ text, size: 24, color: "000000", font: FONT_BODY })],
  });
}

// ════════════════════ CONTENT ════════════════════
const body = [];
/* === CHAPTER 1 === */
body.push(h1("1. Ijro xulosasi (Executive Summary)"));
body.push(para([
  "Bu hisobot InspireTrade terminalkasidagi XAUUSD (oltin) ma'lumotlar oqimining to'liq texnik auditidir. Audit faqat tahlil rejimida o'tkazildi: hech bir kod, sozlash yoki provayder o'zgartirilmadi. Barcha xulosalar kod o'qish, ishlab chiqarish bundle'ini tekshirish, jonli provayder probe'lari va mavjud test to'plamini ishga tushirish asosida qilingan; har bir topilma uchun aniq fayl, satr va funksiya ko'rsatilgan.",
]));
body.push(para([
  "Asosiy natija: XAUUSD ikki mustaqil oqim orqali ishlaydi. Chart oqimi brauzerdan to'g'ridan-to'g'ri gold-api.com bepul spot API'sini har 1 sekundda so'raydi (REST polling, WebSocket yo'q), joriy minutlik shamni klient o'zi quradi va uni localStorage hamda Firebase RTDB'ga o'zi yozadi. Tarixiy shamlar esa Dukascopy (BID M1, asosiy), TwelveData (kalitli zaxira), stooq (kunlik) va server RTDB shard'laridan yig'iladi. Ijro (savdo) oqimi esa alohida: ",
  { c: "api/trading" }, " orqali server tomondan gold-api'ni 5 sekundlik kesh bilan so'raydi. Bu ikki oqim bir-biridan mustaqil keshlarga ega.",
]));
body.push(para([
  "Eng katta aniqlik cheklovi provayderda: gold-api javobidagi ",
  { c: "updatedAt" }, " muhri real bozordan taxminan 13-30 sekund kechikadi (jonli probe: 25-35 sekund kuzatildi). Shamlar shu kechikishga ega ma'lumotdan quriladi, va bu kod orqali kamaytirib bo'lmaydi. Ikkinchi muhim topilma: klient ",
  { c: "spot-duka-tail" }, " action'ini chaqiradi, lekin deploy qilingan ",
  { c: "api/quotes.js" }, " bundle'ida bu handler umuman mavjud emas (grep: klientda 1, serverda 0). Ya'ni Dukascopy tick-mabon 'tail' birlashtirish funksiyasi o'lik yo'lda va ishlab chiqarishda hech qachon bajarilmaydi.",
]));
body.push(para([
  "Phase 49 'latency improvements' tekshirildi: uchta asosiy o'zgarishdan ikkitasi (event-driven catch-up va diagnostika belgisi) haqiqiy ildiz sababga tegadi va SOLVES deb baho landi; 180s dan 30s ga tushirilgan resync esa kechikishni emas, balki RTDB o'qishlarini 6 barobar oshirdi (trade-off). Ammo Phase 49 provayder kechikishini o'zi kamaytirmagan - u faqat klient tomonidagi tiklanish kechikishini hal qilgan. TradingView bilan farqlarning katta qismi provayder tabiatidan (spot vs CME GC=F fyucherslari, BID vs MID, seans chegaralari) keladi va tabiiy hisoblanadi; ayrim implementatsiya kamchiliklari esa 9-bo'limda CRITICAL/HIGH/MEDIUM/LOW darajalarda klassifikatsiya qilingan.",
], { after: 200 }));

/* === CHAPTER 2 === */
body.push(h1("2. XAUUSD ma'lumot manbalari inventari"));
body.push(para([
  "Quyidagi jadvalda XAUUSD uchun ishlatiladigan har bir tashqi provayder, uning aniq endpoint'i, autentifikatsiya turi va qaysi oqimda ishlatilishi ko'rsatilgan. Barcha provayderlar bilan aloqa REST so'rovlar orqali boradi: server tomonda doimiy WebSocket yoki polling tsikli YO'Q - har bir so'rov paytida fetch + TTL kesh ishlaydi. Klient tomonda esa faqat Binance (kripto) uchun WebSocket bor; oltin uchun yo'q.",
]));
body.push(...tbl("XAUUSD provayderlar inventari",
  ["Provayder", "Vazifa", "Endpoint (metod)", "Auth", "Maydonlar"],
  [16, 18, 34, 12, 20],
  [
    ["gold-api.com", "Jonli spot narx (chart + ijro)", [{ c: "GET api.gold-api.com/price/XAU" }], "Yo'q (kalitsiz)", "price, updatedAt (ISO)"],
    ["Yahoo Finance", "Chart fyuchers zaxirasi + batch", [{ c: "GET query1.finance.yahoo.com/v8/finance/chart/GC=F" }], "Yo'q (UA spoof)", "meta.regularMarketPrice, timestamp[], quote[0].ohlc"],
    ["stooq.com", "Tarix: kunlik CSV + spot CSV", [{ c: "GET stooq.com/q/d/l/?s=xauusd" }], "Yo'q", "CSV: Date,Time,O,H,L,C,V"],
    ["Dukascopy", "Tarix: M1 BID shamlar (asosiy)", [{ c: "GET datafeed.dukascopy.com/datafeed/XAUUSD/.../BID_candles_min_1.bi5" }], "Yo'q (UA spoof)", "LZMA 24-bayt: secOffset,O,C,L,H,vol"],
    ["TwelveData", "Tarix M1 zaxirasi (kalitli)", [{ c: "GET api.twelvedata.com/time_series?symbol=XAU/USD&interval=1min" }], "TWELVE_DATA_API_KEY yoki RTDB config/providerKeys", "datetime UTC, o,h,l,c,v"],
    ["TrueFX", "FX majors jonli bid/ask (oltin uchun ishlatilmaydi)", [{ c: "GET webrates.truefx.com/rates/connect.html?f=csv" }], "Anonim", "CSV: ts_ms, bid, ask, open"],
    ["Binance", "Faqat kripto (BTCUSD va boshqalar)", [{ c: "GET api.binance.com/api/v3/ticker/price" }, " + WS stream"], "Yo'q", "price, klines"],
  ]));
body.push(para([
  "Bid, Ask va spread manbasi: oltin uchun gold-api faqat BITTA narx beradi - haqiqiy bid/ask yo'q. Chart sham xatlari va ijro narxi ham shu bitta narxdan quriladi. Chart ustidagi BID/ASK chiziqlari esa soxtalashtirilgan: yangi server quote (",
  { c: "use-server-quote.ts" }, ", 3s) bo'lsa u farqi ishlatiladi, bo'lmasa o'rtacha narxga platforma spread'i (",
  { c: "SPREAD_PIPS" }, " x pipSize) qo'shib/ayirib chiqariladi (",
  { c: "PriceChart.tsx updateBidAsk:596-620" }, "). FX juftliklarida esa boshqacha: chart BID'ni chizadi (Dukascopy BID tarixiga mos), ijro MID bilan ishlaydi (",
  { c: "quotes.ts:232-236" }, ").",
]));
body.push(para([
  "Fallback zanjirlari va faollashuv shartlari: chart payload uchun zanjir ",
  { c: "quotes.ts:1580-1588" }, " da tanlanadi - metallar uchun [stooq, yahoo(futures identifikatori bilan)], FX 1m uchun [fx-store, yahoo, twelvedata, yahoo-futures, stooq]. Har bir manba xato/timeout (8-9s abort), bo'sh javob (masalan STOOQ_EMPTY, TD EMPTY) yoki sifat rad etish (FLAT_FX_OHLC - 25%+ O=H=L=C shamlar) holatida rad etiladi va keyingisiga o'tiladi. Keshlangan eski javob xatodan yaxshiroq: upstream throw bo'lsa ",
  { c: "cachedPayload" }, " (",
  { c: "quotes.ts:158-180" }, ") eski ma'lumotni qaytaradi. Yakuniy muvaffaqiyatsizlikda HTTP 200 bilan {ok:false, error:'FEED_UNAVAILABLE'} qaytadi - klient esa xato ekrani ko'rsatadi va hech qachon soxta narx chizmaydi.",
]));
body.push(para([
  "Konversiya va normalizatsiya: Dukascopy butun sonlari metals uchun 1000 ga bo'linadi (",
  { c: "duka.ts:41-47" }, "), TrueFX big-figure qatlamlari qo'shiladi (1.09 + 921 = 1.09921), stooq CSV Europe/Berlin devor vaqtidan UTC ga per-bar konvertatsiya qilinadi (",
  { c: "quotes.ts:78-91" }, "), TwelveData datetime'iga 'Z' qo'shib UTC o'qiladi. Server tomonda agregatsiya ",
  { c: "aggregateBars (shared/terminal.ts:269)" }, " orqali M1 dan N-minutgacha, hafta dushanba-ankorli, oy UTC 1-si bilan amalga oshadi. Narx identifikatori ",
  { c: "assertPriceIdentity (feed-validation.ts:299)" }, " bilan tekshiriladi: XAU uchun [1000, 20000] banddan tashqari har qanday qiymat FEED_IDENTITY xatosi bilan rad etiladi.",
], { after: 200 }));

/* === CHAPTER 3 === */
body.push(h1("3. To'liq ma'lumot oqimi arxitekturasi (data flow)"));
body.push(para([
  "Quyidagi jadval XAUUSD jonli narxining tashqi provayderdan ko'rinadigan chart gacha bo'lgan to'liq yo'lini bosqichma-bosqich ko'rsatadi. Har bir bosqich uchun aniq fayl va funksiya ko'rsatilgan; bu zanjirni o'qish 'qayerda kechikish yoki nomuvofiqlik yuzaga kelishi mumkin' savoliga javob beradi.",
]));
body.push(...tbl("Chart oqimi: provayderdan canvasgacha",
  ["Bosqich", "Fayl / funksiya", "Nima bo'ladi"],
  [8, 40, 52],
  [
    ["1", [{ c: "gold-api.com/price/XAU" }], "Tashqi REST provayder: spot narx + ISO updatedAt muhri (muhri ~13-30s kechikadi)"],
    ["2", [{ c: "market-data.ts spotPoll:1167-1228" }], "Brauzer fetch, 3.5s AbortController, xatoda eksponensial backoff (1s dan 30s gacha), 5 xato = disconnected"],
    ["3", [{ c: "market-data.ts spotTickerOn:1143" }], "Har code uchun BITTA 1s interval (kod bo'yicha dedupe), barcha obunachilarga handler"],
    ["4", [{ c: "spot-tail.ts recordSpotTick:80-87" }], "M1 bucket: Math.floor(now/60)*60; o=birinchi, h/l=envelope, c=oxirgi, s=sample soni (volume o'rnida)"],
    ["5", [{ c: "market-data.ts subscribeFeed:697-706" }], "mergeSpotTail(bars, price, sec, 5): joriy bucket yangilanadi yoki ≤5 flat-bridge; >2% outlier rad etiladi"],
    ["6", [{ c: "localStorage it_spot_rec_XAU" }], "Tugallangan minutlar darhol yoziladi (maks 4320 sham, 8 kunlik kesim)"],
    ["7", [{ c: "market-data.ts ensureSpotFlusher:1355" }], "Har 20s POST /api/quotes?action=spot-record (background tab'da hide paytida ham flush)"],
    ["8", [{ c: "api/_src/quotes.ts spot-record (~470)" }], "Server RTDB spotTicks/{code} ga yozadi (seans filtri + 2% guard + identity band)"],
    ["9", [{ c: "market-data.ts loadRecordedSpot:786" }], "30s resync: server RTDB shamlar ∪ lokal ∪ joriy minut; minuteIslandFilter + staleRunFilter"],
    ["10", [{ c: "shared/terminal.ts aggregateBars:269" }], "M1 dan tanlangan TF ga klient agregatsiyasi (W dushanba-ankor, M UTC 1-si)"],
    ["11", [{ c: "PriceChart.tsx applyBarsToSeries:1339" }], "set rejimi (to'liq setData) yoki update rejimi (updateMain faqat oxirgi sham); pureAppend optimizatsiyasi"],
    ["12", [{ c: "lightweight-charts v4" }], "addCandlestickSeries, UTCTimestamp, update()/setData() - canvas"],
  ]));
body.push(para([
  "Ijro oqimi esa alohida zanjir: TradingPanel har 3 sekundda ",
  { c: "GET /api/trading?action=quote&symbol=XAUUSD" }, " so'raydi (har bir o'rnatilgan komponent UCHUN alohida interval!), server tomondan ",
  { c: "api/_src/trading/prices.ts getMids:89" }, " gold-api'ni 5s TTL kesh bilan so'raydi (gold-api tushib qolsa oltin bo'yicha quote umuman yo'q - 503). Savdo pozitsiyalari self-chaining cron (",
  { c: "trading/cron.ts runTradingCron:96" }, ", 45s byudjet) bilan baholanadi. Bu oqim quotes.ts chart oqimi bilan PROVAYDERLARNI ulashadi, lekin keshlari alohida - ya'ni chart 1s dan yangilanib, tiket 3-5s dan kechikib ko'rsatishi tabiiy.",
]));
body.push(para([
  "Bir nechta mustaqil narx 'magazinlari' mavjud va bu nomuvofiqlik manbaidir: (1) spot ticker bus (1s), (2) price-store (250ms flush, useSyncExternalStore), (3) serverQuote 3s - PriceChart, TradingPanel, MarketInfoPanel har biri O'Z intervalini yaratadi (3 nusxa), (4) quotes-context 45s snapshot, (5) blotter usePriceMap, (6) MarketInfoPanel 1s UI tick. Natijada bir ekranda Bid/Ask paneli 3-5s kechikgan qiymatni, chart 1s lik qiymatni, watchlist 250ms lik qiymatni ko'rsatishi mumkin. Bu dizayn xatosi emas, lekin foydalanuvchiga 'qaysi raqam haqiqiy' savolini tug'diradi (9-bo'lim MEDIUM-4).",
], { after: 200 }));

/* === CHAPTER 4 === */
body.push(h1("4. API va provayder tafsilotlari"));
body.push(para([
  "Server function arxitekturasi: chart feed bitta dispatcher - ",
  { c: "api/quotes.js" }, " (git'ga commit qilingan esbuild bundle; manba ",
  { c: "api/_src/quotes.ts" }, ", 1683 satr). Bundle tizimi @vercel/node'ning .ts kompilyatsiya muammolarini chetlab o'tish uchun joriy qilingan (",
  { c: "scripts/build-api.mjs" }, "). Vercel buildCommand faqat ",
  { c: "npm run build" }, " (vite) - build:api deploy paytida yugurmaydi, ya'ni PRODUCTION'DA COMMIT QILINGAN bundle ishlaydi. Bu bir muhim xulosani tasdiqlaydi: bundle ichida spot-duka-tail handler yo'qligi (7-bo'lim va 9-bo'lim HIGH-1) production uchun ham haqiqiy.",
]));
body.push(...tbl("Provayder limitlari va ishonchlilik (kod izohlari va konfiguratsiyadan)",
  ["Provayder", "Limit / risk (kod dalili)", "Holat"],
  [16, 64, 20],
  [
    ["gold-api", "Bepul, kalitsiz; javob muhri ~13-30s kech (quotes.ts:190 izohi 'measured 2026-11-19'); server TTL 30s; stamp >10min = bozor yopiq (STALE_SPOT)", "Jonli probe bilan tasdiqlandi"],
    ["Yahoo", "Vercel serverless IP'lariga 429/999 qaytaradi (quotes.ts:10-11); 8s timeout; GC=F = CME fyuchers, spot emas", "Kod izohi; probe OK"],
    ["stooq", "Intraday arxiv serverless IP'lardan bloklangan (hist.ts:561 'STOOQ_403 live-verified'); browser PoW challenge xavfi (quotes.ts:411)", "Probe: sandbox'dan timeout"],
    ["Dukascopy", "CDN datacenter IP'larga burst 429/503 (duka.ts:69); 3 retry + backoff; kunlik budget 600-1200 fayl (config/dukaUsage, config/dukaUsage/metals)", "Kod + RTDB budget"],
    ["TwelveData", "Free tier 8 so'rov/min, 800 kredit/kun (quotes.ts:369); TD_DAILY_BUDGET 260, HIST_TD_DAILY_BUDGET 150; RTDB hisoblagichlar config/tdUsage", "Kod konfiguratsiyasi"],
    ["TrueFX", "Anonim, bitta so'rov barcha juftlik; 2s TTL + in-flight dedupe 'free endpointni ezmaslik' uchun (truefx.ts:89-99); oltin yo'q", "Kod izohi"],
    ["Binance", "Kripto uchun; WS + 4s CONNECT_TIMEOUT + 15s watchdog + endpoint rotatsiyasi", "Oltin bilan aloqasi yo'q"],
  ]));
body.push(para([
  "Vaqt zonalari va seanslar: barcha sham vaqtlari epoch sekund UTC. Seans logikasi NY devor vaqti bilan DST-to'g'ri: metallar yakshanba 18:00 NY ochiladi, juma 17:00 NY yopiladi, kundalik 17:00-18:00 NY pauza (",
  { c: "shared/market-hours.ts:41-49, closedIntervals:149, filterClosedCandles:191" }, "). Bu filtr chart o'qish, shard yozish va FX intraday payload uchun qo'llanadi. Kalendariy ta'tillar (CME festivallari) DIZAYN bo'yicha YO'Q (",
  { c: "HOLIDAYS = {}" }, ", market-hours.ts:38) - ta'til kunlarida soxta 'gap'lar paydo bo'lishi kutilgan. Aloida nomuvofiqlik: ",
  { c: "hist-sessions.inMarketHours:11-27" }, " qattiq UTC ishlatadi (yak 22:00 UTC / ju 21:00 UTC) va NY dvigateldan DST paytida 1 soat farq qiladi - lekin u faqat gap-skan uchun, serve qilishda ishlatilmaydi (tasiri yo'q deb taxmin qilinadi).",
], { after: 200 }));

/* === CHAPTER 5 === */
body.push(h1("5. Jonli narx va sham yasalishi tahlili"));
body.push(h2("5.1. M1 sham qurilishi"));
body.push(para([
  "M1 sham to'liq klient tomonda quriladi. Har bir YANGI (distinct) 1s narx ",
  { c: "spot-tail.ts recordSpotTick:80-87" }, " ga tushadi: bucket ",
  { c: "Math.floor(nowSec/60)*60" }, " (klient UTC clock!), o = minutdagi birinchi kuzatilgan narx, h/l = yuguruvchi envelope, c = oxirgi, s = namunalar soni (volume o'rnida ixlosam bilan ko'rsatiladi). Bu HAQIQIY tick OHLC emas - 1 sekundlik SAMPLING. Intraminute wick'lar (1s ichidagi spike'lar) ushlanmaydi; P77 o'lchovi bilan minutda ~2 marta narx o'zgarishi kuzatilgan - ya'ni M1 sham odatda 1-2 namunadan iborat bo'ladi.",
]));
body.push(h2("5.2. Vaqt shtamplari va UTC tekislanish"));
body.push(para([
  "Sham ochilish vaqti KLIENT soatidan olinadi, provayder muhridan emas. gold-api narxi o'zi ~20-30s kechikkan bo'lsa, shu kechikkan narx 'hozirgi minut' bucket'iga yoziladi - ya'ni sham mazmunida ~20-30s ofset mavjud, garchi bucket stamp toza minutga tekislangan bo'lsa ham. Klient soat faol foydalanuvchida NTP bilan aniqlanadi, lekin noto'g'ri soatli qurilmada bucket ofseti to'g'ridan-to'g'ri xatoga aylanadi (server tomonda bu yo'q - klient o'zi yozadi). Higher-TF bucket'lar (",
  { c: "mergeSpotTail(bars, price, sec, 5)" }, ") ham xuddi shu tick'dan intra-bucket yangilanadi: H1 sham soat ichida uzluksiz o'zgaradi, minut yopilganda esa 30s resync yoki catch-up bilan qaytadan hisoblanadi.",
]));
body.push(h2("5.3. Etkizmay qolgan tick'lar, duplikatlar, tartib"));
body.push(para([
  "Tugallangan minutlar localStorage'ga darhol yoziladi va 20s flusher orqali RTDB'ga yuboriladi; brauzer yopilsa, shu 20s ichidagi minutlar yo'qoladi (klient yo'qolganda hech kim yozmaydi - RTDB'da recorder faqat ochiq brauzerlar hisobiga tirik). Yetishmayotgan bucket'lar uchun ",
  { c: "mergeSpotTail" }, " ko'pi bilan 5 ta FLAT bridge sham (o=h=l=c=oldingi close, volume=0) qo'yadi, undan katta gapni halol tarzda qoldiradi (>maxFill → null → P49 catch-up reload). Duplikat va tartibsiz yangilanishlar ",
  { c: "upsertBar (market-data.ts:48-55)" }, " statistik hisoblagichlari (onDuplicate, onOutOfOrder) va ",
  { c: "dedupSort" }, " bilan har javobda tozalanadi. Sifat filtrlari: ",
  { c: "checkBar" }, " (OHLC envelope), ",
  { c: "minuteIslandFilter:341" }, " (qotib qolgan ~2% plato), ",
  { c: "staleRunFilter:520" }, " (muzlatilgan provayder platosi), ",
  { c: "spotMergeGuard:273" }, " (tarix >1 bucket eski yoki >2% farq bo'lsa spot bo'yoqlikni rad etish).",
]));
body.push(h2("5.4. Shamlar provayder ma'lumotidan farq qiladimi?"));
body.push(para([
  "HA, uch xil sabab bilan. Birinchisi - dizayn tabiati: 1s sampling, BID-mabon Dukascopy tarixi vs gold-api spot jonli qirra, stooq close kunlik qatlam - uch xil narx asosi bitta chartda birlashadi; qatlamlar almashganda (deepenSpotHistory background repaint) daraja sakrashlari mumkin. Ikkinchisi - merge qoidasi: ",
  { c: "mergeSpotCandles (spot-tail.ts:94-105)" }, " 'open avvalgi yozuvchiga, close keyingi yozuvchiga' qoidasi bilan server va lokal shamni qorishtiradi; bu yo'qolishni oldini oladi, lekin provayderning asl OHLC'sidan chetlashish mumkin. Uchinchisi - flat-bridge shamlar volume=0 bilan vizual 'fake' bar paydo qiladi (halol, lekin ko'rinadigan). Baribir, provayderning O'Z ma'lumotiga nisbatan (gold-api spot ketma-ketligi) chart ichki izchil: soxta narx yo'q, 2% guard va identity band buni ta'minlaydi.",
], { after: 200 }));

/* === CHAPTER 6 === */
body.push(h1("6. Vaqt oralig'lari tahlili (M1 dan MN1 gacha)"));
body.push(para([
  "XAUUSD uchun qo'llab-quvvatlanadigan TF ro'yxati ",
  { c: "shared/terminal.ts:94" }, " da: 1m, 3m, 5m, 15m, 30m, 1h, 2h, 4h, 1d, 1W, 1M. Kritik fakt: metallar uchun BARCHA TF bir xil manbadan - o'zi yozib olingan M1 ketma-ketligidan - klient tomonda agregatsiya qilinadi (",
  { c: "market-data.ts:920 aggregateBars(m1, sec/60)" }, "). Alohida per-TF provayder so'rovi yo'q. Server tomonda ham READ_AGG_CHAIN fold (3m/5m/15m/30m/1h M1'dan; 2h/4h 1h yoki M1'dan; 1W 1d'dan, 90 kunlik M1 oynasi bilan) mavjud - lekin bu faqat shard yetishmaganda ishlaydi.",
]));
body.push(...tbl("TF-ma-TF manba va jonli yangilanish mexanizmi",
  ["TF", "Tarix manbasi", "Agregatsiya", "Jonli yangilanish"],
  [10, 34, 24, 32],
  [
    ["M1", "Self-recorded (klient) + RTDB spotTicks + Duka backfill (Tail DEAD - HIGH-1)", "Yo'q (asos)", "Har 1s distinct tick bilan mergeSpotTail"],
    ["3m-30m", "Xuddi shu M1", [{ c: "aggregateBars" }, " klientda"], "Intra-bucket tick + 30s resync qayta agregatsiya"],
    ["1h", "Xuddi shu M1", "Klient agregatsiya", "Intra-bucket tick (soat davomida uzluksiz)"],
    ["2h/4h", "M1 yoki 1h shard fold (server)", "Klient/server fold", "Xuddi 1h mexanizm"],
    ["1d", "RTDB shardlar + stooq daily + normalizeDailyAnchors (noon-snap)", "UTC midnight anchor", "Joriy kun tick + resync"],
    ["1W", "1d shardlar", "Dushanba-ankor fold", "Joriy hafta tick + resync"],
    ["1M", "1d shardlar", "UTC 1-si fold", "Joriy oy tick + resync"],
  ]));
body.push(para([
  "TF-lar orasidagi izchillik yuqori, chunki hammasi bitta M1 dan keladi - bu yaxshi dizayn. Xavf esa M1'ning O'ZIDA: 8 kunlik localStorage qatlami (it_spot_rec_XAU), RTDB spotTicks qatlami, Dukascopy BID backfill qatlami va (ishlamayotgan) Duka tail qatlami birlashadi. Duka BID vs gold-api spot farqi tarixan 0.2-0.5% darajasida bo'lishi mumkin (bid-ask va provayder kalibrovkasi) - merge qoidasi 'open avvalgi yozuvchidan, close keyingi yozuvchidan' bo'lgani uchun qatlam almashish nuqtalarida daraja siljishi M1, keyin u avtomatik butun TF daraxtiga tarqaladi. Bu 9-bo'limda HIGH-3 sifatida yozilgan; miqdorini o'lchash uchun RTDB'ga kirish kerak (13-bo'lim).",
], { after: 200 }));

/* === CHAPTER 7 === */
body.push(h1("7. Kechikish va unumdorlik tekshiruvi"));
body.push(h2("7.1. Kechikish zanjiri (end-to-end)"));
body.push(para([
  "XAUUSD chartidagi umumiy kechikish beshta qatlam yig'indisidir. (1) Provayder: gold-api muhri real bozordan ~13-30s kech - jonli probe bu diapazonni tasdiqladi; bu eng katta hadis. (2) Polling: klient 1s intervalda so'raydi - bu qatlam kam sonli. (3) Server keshlari: barsCache 12s fresh / 60s stale, spotCache 30s, s-maxage=15 + SWR=45 - server route'idan o'tadigan so'rovlar uchun qo'shimcha kechikish. (4) Recorder: 20s flush + 30s resync - yangi qurilma ochilganda yoki catch-up ishlaganda qirra 30s gacha eski bo'lishi mumkin. (5) Render: rAF-coalesced, imperativ - deyarli 0s. Phase 49'gacha asosiy muammo (4)-qatlamda edi: merge rad etilsa chart 180s'gacha muzlab qolardi.",
]));
body.push(h2("7.2. Phase 49 tekshiruvi (dalil asosida)"));
body.push(...tbl("Phase 49 o'zgarishlari bahosi",
  ["O'zgarish", "Fayl / satr", "Baho", "Izoh"],
  [26, 26, 12, 36],
  [
    ["Event-driven catch-up (merge rad etilganda darhol reload, 10s throttle)", [{ c: "market-data.ts:708-728" }], "SOLVES", "Haqiqiy ildiz sabab (180s muzlash) yo'q qilingan"],
    ["Resync 180s → 30s", [{ c: "market-data.ts:740-743" }], "PARTIAL", "Konservgensiya 6x tez, lekin RTDB o'qishlari 6x oshdi"],
    ["Diagnostika badge (provayder, stamp lag, cadence, STALE)", [{ c: "PriceChart.tsx:2472-2493" }], "SOLVES (disclosure)", "Kechikishni kamaytirmaydi, ko'rsatadi"],
    ["p49harness.tsx o'lchov stendi", [{ c: "client/p49-harness.html" }, " (dev-only)"], "COSMETIC", "Production'ga kirmaydi (vite.config tasdiqlaydi)"],
    ["mergeSpotTail rad-etish kontrakti testi", [{ c: "tests/spot-tail.test.ts:174-187" }], "SOLVES (test)", "P49 catch-up logikasi O'ZI testlanmagan"],
  ]));
body.push(para([
  "Xulosa: Phase 49 klient tomonidagi tiklanish kechikishini haqiqiy hal qildi, ammo provayder kechikishiga (eng katta qatlam) tegmadi va polling'ni kamaytirmadi. 'XAUUSD chart har doim ~20-30s kechikkan' holati saqlanadi - buni faqat boshqa (tick-level yoki tezroq) spot manba o'zgartirishi mumkin. Bu kod xatosi emas, provayder cheklovi.",
]));
body.push(h2("7.3. React unumdorligi va poyga shartlari"));
body.push(para([
  "Per-tick React xarajati PriceChart'da ataylab NOL: feed callback ref va series'larni imperativ yangilaydi (header izohi: 'every live tick cause ZERO React re-renders' - kod bilan tasdiqlandi). Lekin ",
  { c: "usePriceMap() (PriceChart.tsx:724)" }, " convPrices uchun price-store har flush'da (≤4/s) BUTUN PriceChart komponentini qayta render qiladi - bu eng katta qolgan re-render manbai (MEDIUM-5). setState-per-tick yo'q; plTick 1s faqat ochiq pozitsiyalar bilan; indikator qayta hisoblash ≤2Hz signature-cache orqali. Background tab'da interval'lar to'xtatilmaydi - browser throttle ularni 1s dan 1 minutgacha siqadi; bu holatda P49 catch-up yo'li tiklanishni o'z zimmasiga oladi (10s throttle bilan). Poyga shartlari: inflight-guardlar (",
  { c: "market-data.ts:635" }, "), refcounted teardown (:767-776), StrictMode timer guardlari (:652-655) mavjud; duplikat interval oqishi kod tekshiruvida topilmadi (ASSUMPTION: faqat o'qish orqali tasdiqlandi).",
], { after: 200 }));

/* === CHAPTER 8 === */
body.push(h1("8. TradingView bilan solishtirish"));
body.push(para([
  "TradingView oltin grafiklari odatda CME GC (COMEX fyucherslari) yoki OTC spot feed'laridan (LSEG va boshqa vendorlar) real-tick darajasida keladi. InspireTrade esa bepul gold-api spot narxidan 1s sampling bilan sham quradi va tarixni Dukascopy BID / stooq / TwelveData dan yig'adi. Demak ikki grafik ASOSAN turli manbalarga qurilgan va bir xil bo'lishi umum qilinmasligi kerak - bu auditning asosiy talablaridan biri edi.",
]));
body.push(...tbl("Kutiladigan farqlar (tabiiy) va defekt ko'rsatkichlari",
  ["Farq manbai", "TradingView", "InspireTrade", "Tabiiy/Defekt"],
  [22, 26, 30, 22],
  [
    ["Instrument", "GC=F fyuchers yoki OTC spot (session kontraktlari bilan)", "gold-api spot (fyuchers premiyasi yo'q, foiz xarajatlari yo'q)", "Tabiiy: daraja farqi ~ premiya/pauza"],
    ["Narx tomoni", "Kontraktga qarab last/bid", "Jonli: bitta spot; tarix: Duka BID + stooq close", "Tabiiy, lekin qatlam splice sakrashi = Defekt belgisi"],
    ["Tick resolution", "Real tick (millisecond)", "1s polling + ~20-30s provayder lag", "Tabiiy: intrabar wick'lar farqi"],
    ["Seans chegaralari", "Exchange session (CME)", "NY devor vaqti (DST-to'g'ri), 17:00-18:00 pauza", "Tabiiy; ta'til kalendari YO'Q = Defekt xavfi"],
    ["Daily anchor", "Exchange UTC offset", "UTC midnight (normalizeDailyAnchors)", "Tabiiy (yo 1 kun farqi - allaqachon tuzatilgan)"],
    ["Volume", "Haqiqiy kontrakt volume", "s = 1s namunalar soni (halol label)", "Tabiiy - taqqoslash BEFoyda"],
    ["Update frequency", "Tick-driven", "1s poll (client), 3-5s (ijro quote), 30s (resync)", "Tabiiy"],
  ]));
body.push(para([
  "Qaysi farqlar implementatsiya defektini ko'rsatadi: (1) 2% dan katta MUNTAZAM daraja farqi - 2% spotMergeGuard odatda bunday hodisalarni rad etadi, lekin deep history reload paytida qatlam splice sakrashlari (HIGH-3) aynan shunday ko'rinadi; (2) flat plato (O=H=L=C uzun ketma-ket) - minuteIslandFilter va staleRunFilter aynan shuni tozalaydi, lekin ular faqat o'tgan shamlarga qo'llanadi, jonli qirradagi plato halol ko'rsatiladi; (3) weekend'dagi sham - filterClosedCandles NY seansidan tashqarini olib tashlaydi; (4) bir minutda ikkita M1 sham yoki retroaktiv o'zgarish - upsertBar tartibini saqlaydi. Ya'ni asosiy defekt-xavflar splice va ta'tillar bo'ylab to'plangan; provayder farqi esa tabiiy va disclosed.",
], { after: 200 }));

/* === CHAPTER 9 === */
body.push(h1("9. Aniqlangan xatolar va ildiz sabablar (klassifikatsiya)"));
body.push(...tbl("Xatolar ro'yxati (CRITICAL/HIGH/MEDIUM/LOW)",
  ["Daraja", "Muammo va dalil", "Ta'sir", "Tavsiya yo'nalishi"],
  [12, 42, 24, 22],
  [
    ["HIGH-1", [{ c: "spot-duka-tail" }, " handler YO'Q: klient ", { c: "market-data.ts:828" }, " chaqiradi; server ", { c: "quotes.ts" }, " va deploy qilingan ", { c: "api/quotes.js" }, " bundle'ida grep=0. Endpoint BAD_SYMBOL bilan rad etadi, loadDukaTail har doim bo'sh qaytaradi"], "Dukascopy tick-tail merge o'lik yo'l; jonli qirra faqat self-recorded lokal shamlarga tayanadi; yangi qurilma/tab'da qirra 30s resyncgacha bo'sh", "Handler qo'shish yoki klient chaqiruvini olib tashlash (eng tez javob)"],
    ["HIGH-2", "gold-api muhri ~13-30s kech (kod izohi) - jonli probe 25-35s kuzatdi; sham bucket KLIENT soatidan; M1 odatda 1-2 namuna", "Butun chart oqimi provayder kechikishi bilan bor; 'real-time' talabi bajarilmaydi", "Tezroq/tick-level spot manba yoki stamp-bucketing; kamida uchun disclosure badge (bor) saqlansin"],
    ["HIGH-3", "Tarix qatlamlari turli narx asosida: Duka BID vs gold-api spot vs stooq close; mergeSpotCandles 'open early/close late' qoidasi qatlam almashuvida daraja siljishiga olib kelishi mumkin", "Deepen repaint paytida splice sakrashlari; TF daraxtiga tarqaladi", "Qatlam kalibrovka ofseti yoki bitta asosga normalizatsiya"],
    ["MEDIUM-4", "GET /api/trading?action=quote 3s interval HAR komponentda: PriceChart:636, TradingPanel:63, MarketInfoPanel:143 (3+ nusxa)", "Ortiqcha so'rovlar, server yuk, panellar orasida farqli kechikish", "Singleton + refcount pattern (spotTickerOn'day)"],
    ["MEDIUM-5", [{ c: "usePriceMap() (PriceChart.tsx:724)" }, " convPrices uchun ≤4/s BUTUN komponent re-render"], "Eng katta chart komponenti qayta reconcile bo'ladi", "Faqat conv uchun alohida mayda komponent/selector"],
    ["MEDIUM-6", [{ c: "authedFetch (api.ts:8-33)" }, " timeout va retry YO'Q"], "Network recovery sekin; ilg'ab tashlangan so'rovlar yo'q", "AbortSignal.timeout + 1-2 retry"],
    ["MEDIUM-7", "quotes.ts va hist.ts'da console.* = NOL; provider xato/fallback decision loglanmaydi; FeedStats faqat klient xotirada", "Operator observability: server tomonda ko'rinmaydi", "Feed qarorlarini log + RTDB metrics"],
    ["MEDIUM-8", [{ c: "HOLIDAYS = {} (market-hours.ts:38)" }, " - ta'til kalendari bo'sh"], "CME ta'til kunlarida soxta gap/flat fill", "Statik yillik ta'til jadvali"],
    ["MEDIUM-9", [{ c: "history-loader.ts:133" }, " - bitta chunk fail butun range load'ni abort qiladi, retry yo'q"], "Backtest/replay yuklashlar noqaror", "Chunk retry + qisman natija"],
    ["MEDIUM-10", "P49 resync 30s: har ochiq metall chart uchun RTDB read 30s dan", "O'qish hajmi 6x (trade-off qilingan)", "RTDB push/onValue ga o'tish yoki ETag"],
    ["LOW-11", [{ c: "hist-sessions.inMarketHours" }, " qattiq UTC (yak 22:00/ ju 21:00) vs NY DST dvigatel: DST'da 1h farq"], "Faqat gap-skan; serve qilmaydi", "hist-sessions'ni market-hours'ga o'tkazish"],
    ["LOW-12", "api/_src/**/*.js compiled copies git'da .ts bilan birga; quotes.ts O'ZI git'da yo'q (faqat bundle commit)", "Source-of-truth chalkashligi, stale shadow xavfi", "Bundle'larni commit, _src kopiyalarini ignore"],
    ["LOW-13", "Volume = s (namunalar soni), label halol (MarketInfoPanel.tsx:192)", "Volume bilan taqqoslash noaniq", "Hujjatlashtirish (bor) - o'zgarish shart emas"],
  ]));
body.push(para([
  "CRITICAL darajadagi topilma YO'Q: hech bir xato to'g'ridan-to'g'ri soxta narx chizmaydi yoki savdo qarorini bevosita buzmaydi. Identity band, 2% guard, OHLC envelope, seans filtri va halol xato ekranlari ma'lumot butunligini himoya qiladi. Eng yaqin xavf HIGH-3 (splice) va HIGH-1 (tail dead path): ular aniqlikni pasaytiradi va foydalanuvchida 'chart noaniq/ishonchsiz' taassuroqini keltirib chiqaradi.",
], { after: 200 }));

/* === CHAPTER 10 === */
body.push(h1("10. Ustuvor tavsiyalar (bajarilmagan - faqat yo'nalish)"));
body.push(numbered("rec-list", "HIGH-1 ni yopish: spot-duka-tail handler'ini serverga qo'shish yoki klientdagi o'lik chaqiruvni olib tashlash - eng kichik mehnat, eng aniq foyda."));
body.push(numbered("rec-list", "Provayder kechikishini qisqartirish: tick-level yoki tezroq spot manba (pullik/otc feed) baholash yoki gold-api'ni server tomondan ko'proq so'rov bilan poll qilib, RTDB'ga stamp bilan yozish; klient esa stamp-bucket asosida chizsin."));
body.push(numbered("rec-list", "Qatlam kalibrovkasi: gold-api spot va Duka BID/stooq close orasidagi o'rtacha ofsetni o'lchab, deep reload qatlamlariga normallashuv qo'shish - splice sakrashlarini kamaytirish."));
body.push(numbered("rec-list", "serverQuote'ni singleton + refcount qilish (3 nusxa → 1), polling intervalini komponentlar bo'ylab bo'lish."));
body.push(numbered("rec-list", "usePriceMap konsumatorini PriceChart'dan alohida mayda komponentga chiqarish - butun chart re-render'ini yo'q qilish."));
body.push(numbered("rec-list", "authedFetch'ga timeout + cheklangan retry; history-loader chunk'lariga retry va qisman natija."));
body.push(numbered("rec-list", "Server feed observability: quotes.ts chain qarorlari (source, delaySec, rad sabablari) log + RTDB metrics; FeedStats'ning server ko'rinishini oshirish."));
body.push(numbered("rec-list", "CME ta'til kalendari (statik yillik) - false gap'larni yo'qotish."));
body.push(numbered("rec-list", "Recorder'ning recorder-dependent tabiatini kamaytirish: RTDB spotTicks'ga server-side polling (cron yoki function) qo'shish - brauzer yopilganda recorder o'lishini oldini olish."));
body.push(numbered("rec-list", "P49 catch-up logikasiga unit test (hozir faqat mergeSpotTail kontrakti testlangan)."));

/* === CHAPTER 11 === */
body.push(h1("11. Aniq fayllar va funksiyalar (reference)"));
body.push(...tbl("Klient (client/src)",
  ["Fayl", "Kalit funksiyalar / satrlar"],
  [34, 66],
  [
    [[{ c: "lib/market-data.ts" }], [{ c: "spotPoll:1167" }, ", ", { c: "spotTickerOn:1143" }, " (1s interval:1152), ", { c: "subscribeFeed:623-728" }, " (P49 catch-up:708), ", { c: "loadRecordedSpot:786" }, ", ", { c: "loadDukaTail:828 (DEAD)" }, ", ", { c: "ensureSpotFlusher:1355" }, ", ", { c: "recordSpot:1307" }, ", ", { c: "FeedStats:1433-1462" }, ", ", { c: "spotMeasuredUpdateSec:1230" }, ", ", { c: "loadFeed:1574" }, ", ", { c: "deepenSpotHistory:958" }]],
    [[{ c: "lib/spot-tail.ts" }], [{ c: "mergeSpotTail:30-56" }, " (2% guard:38, maxFill:34/49), ", { c: "recordSpotTick:80-87" }, ", ", { c: "mergeSpotCandles:94-105" }, ", ", { c: "isProviderBar:127-136" }]],
    [[{ c: "components/terminal/PriceChart.tsx" }], [{ c: "createMainSeries:208" }, ", ", { c: "applyBarsToSeries:1339-1358" }, ", feed routing ", { c: "1616-1683" }, " (pureAppend:1623), ", { c: "upsertLocal:3416" }, ", ", { c: "updateBidAsk:596-620" }, ", badge ", { c: "2472-2493" }, ", scroll-back ", { c: "1068-1109" }]],
    [[{ c: "lib/price-store.ts" }, " / ", { c: "lib/quotes-context.tsx" }, " / ", { c: "hooks/use-server-quote.ts" }], [{ c: "FLUSH_MS=250:12" }, " / ", { c: "REFRESH_MS=45000:15" }, " / ", { c: "setInterval(poll,3000):37" }]],
    [[{ c: "lib/news-api.ts / lib/history-loader.ts" }], [{ c: "SYMBOLS:6" }, " / ", { c: "loadHistoryRange:158" }, ", chunk fail abort ", { c: ":133" }]],
  ]));
body.push(...tbl("Server (api/_src) va shared",
  ["Fayl", "Kalit funksiyalar / satrlar"],
  [34, 66],
  [
    [[{ c: "quotes.ts" }, " (1683 satr; deploy: ", { c: "api/quotes.js" }, " bundle)"], [{ c: "cachedPayload:158-180" }, ", ", { c: "fetchSpot:198-217" }, " (STALE_SPOT:211), ", { c: "spot-history:447" }, ", ", { c: "spot-record:~470" }, ", batch ", { c: "1072-1145" }, ", zanjirlar ", { c: "1580-1631" }, ", resp shape ", { c: "1264-1277" }, ", headers ", { c: "1678" }]],
    [[{ c: "lib/hist.ts / lib/hist-sessions.ts" }], [{ c: "runBackfillStep:363" }, ", ", { c: "writeShards:102 / readShards:171" }, ", ", { c: "readRange:738" }, ", ", { c: "dukaWalkM1:300 / tdWalkM1:259" }, " / ", { c: "inMarketHours:11" }, " (UTC qattiq - LOW-11), ", { c: "dropClosedAnchors:118" }]],
    [[{ c: "lib/duka.ts / lib/truefx.ts" }], [{ c: "fetchDukaDay:57" }, " (3 retry), ", { c: "decodeDukaDay:101" }, " (O,C,L,H tartibi), point ÷1e3 ", { c: ":41-47" }, " / ", { c: "parseTrueFxRow:67" }, ", 2s cache ", { c: ":93-131" }]],
    [[{ c: "trading/prices.ts / trading/store.ts / trading/cron.ts" }], [{ c: "getMids:89" }, " (SPOT_TTL 5s, gold-api yo'q bo'lsa 503), ", { c: "quotesForState:103" }, ", ", { c: "filterExecutableQuotes:137-148" }, " (EXEC_STALE_MS 120s), ", { c: "runTradingCron:96" }]],
    [[{ c: "shared/terminal.ts / shared/feed-validation.ts / shared/market-hours.ts" }], [{ c: "TIMEFRAMES:94" }, ", ", { c: "aggregateBars:269" }, ", ", { c: "foldBucket:256" }, " / ", { c: "checkBar:79" }, ", ", { c: "spotMergeGuard:273" }, ", ", { c: "minuteIslandFilter:341" }, ", ", { c: "staleRunFilter:520" }, ", ", { c: "bucketStart:227" }, ", ", { c: "assertPriceIdentity:299" }, " / ", { c: "fxWindow:70" }, ", ", { c: "closedIntervals:149" }, ", ", { c: "filterClosedCandles:191" }, ", ", { c: "HOLIDAYS={}:38" }]],
  ]));

/* === CHAPTER 12 === */
body.push(h1("12. Bajarilgan testlar va ularning haqiqiy natijalari"));
body.push(...tbl("Bu audittda amalga oshirilgan tekshiruvlar (2026-11-25)",
  ["Test", "Metod", "Haqiqiy natija"],
  [26, 24, 50],
  [
    ["Mavjud test to'plami", [{ c: "npm test" }, " (node --test, 50 fayl)"], "501/501 PASS (bu sessiyada ishga tushirildi, xato yo'q)"],
    ["spot-duka-tail handler", "grep server + client + deploy bundle", "Klient: 1 topilma; quotes.ts: 0; api/quotes.js (commit qilingan bundle): 0 - HIGH-1 tasdiqlandi"],
    ["gold-api jonli probe x3", "curl api.gold-api.com/price/XAU", "ISO updatedAt muhri; stamp lag ~25-35s kuzatildi (2 sample); 1 marta DNS muvaffaqiyatsizligi (sandbox)"],
    ["TrueFX CSV probe", "curl rates/connect.html?f=csv", "Format tasdiqlandi: ts_ms + big-figure qatlamlar (1.09+878)"],
    ["Yahoo GC=F probe", "curl v8/finance/chart/GC=F", "OK: regularMarketPrice=3512.1, 148 bar 5m, tz America/New_York"],
    ["stooq probe", "curl stooq.com/q/d/l", "Sandbox'dan 10s connection timeout - kod izohlaridagi IP-blok izohiga mos"],
    ["Ishlab chiqarish API", "curl inspiretrade.site/api/quotes", "Auth yo'q: 401 MISSING_TOKEN 0.24-0.55s; /api/trading?action=prices: 400 BAD_ACTION"],
    ["quotes.js 'stale' taxmini", "grep fromFxStore/spot-history bundle'da", "REFUTED: bundle'da zamonaviy zanjir MAVJUD (agent taxmini noto'g'ri)"],
    ["Kod dalillari", "grep/sed aniq satrlar", "spotPoll 1000ms:1152, zanjirlar:1581-1587, outlier 2% + maxFill (spot-tail.ts:34-53), SPREAD_PIPS test, aggregateBars"],
  ]));
body.push(para([
  "Test coverage xulosasi: feed/candle/session mavzusida 14 test fayli mavjud (spot-tail, feed-validation, duka, p77-xauusd-accuracy, phase25/28, execution-quote, instrument-identity, market-sessions, timeframe-consistency va boshqalar). Ularning hech biri P49 catch-up logikasi O'ZINI qamrab olmaydi (faqat mergeSpotTail kontrakti) va server chain qarorlarining unit testlari yo'q. Barcha kod dalillari statik o'qishga tayanadi; ish vaqti (runtime) xatti-harakatlarining bir qismi 13-bo'limda tasdiqlanmagan deb belgilangan.",
], { after: 200 }));

/* === CHAPTER 13 === */
body.push(h1("13. Tasdiqlanmagan sohalar (verifikatsiya chegaralari)"));
body.push(para([
  "Quyidagi sohalar haqida fakt yig'ish imkoni bo'lmadi va ular taxmin sifatida ko'rsatilgan; hech biri dalilsiz 'tuzatilgan' deb ko'rsatilmagan.",
]));
body.push(numbered("unv-list", "Authenticated /api/quotes javob formasi va uning haqiqiy javob vaqti: token yo'qligi uchun 401 kuzatildi (MISSING_TOKEN), ichki kesh holati (barsCache fresh/stale) ish vaqtida o'lchanmadi."));
body.push(numbered("unv-list", "RTDB ichi (spotTicks freshness, hist shard qatlami, histMeta provenance): sandbox'dan production DB tekshirilmadi; splice sakrashining MIQDORI (HIGH-3) o'lchanmagan - faqat mexanizm kod orqali tasdiqlangan."));
body.push(numbered("unv-list", "Vercel runtime loglari, function cold-start davri va istalgan serverless muhitdagi xatti-harakat: loglarga kirish yo'q; maxDuration=60 sozlashlarining amaliy ta'siri o'lchanmagan."));
body.push(numbered("unv-list", "Real brauzer sessiyasida user-visible chart kechikishi: p49harness dev-only va ishlatilmadi; foydalanuvchiga ko'rinadigan umumiy kechikish o'lchovsiz (faqat qatlam-by-qatlam tahlil)."));
body.push(numbered("unv-list", "Binance WebSocket jonli xatti-harakati va endpoint rotatsiyasi: oltin bilan bog'liq emas, faqat kod darajasida ko'rikdi."));
body.push(numbered("unv-list", "gold-api SLA/uptime va rate-limit hujjatlari: rasmiy limit hujjati topilmadi; 1s client polling'ning provayder tomonidan qabul qilinishi uzoq muddatli kafolati yo'q (kodda hech qanday 429-dan himoya faqat backoff bilan)."));
body.push(numbered("unv-list", "TradingView bilan real parallel farq o'lchovi (bir vaqtda ikki grafikdan screenshot/narx solishtirish) o'tkazilmadi - 8-bo'lim arxitektura darajasidagi tahlil."));
body.push(numbered("unv-list", "Dukascopy CDN va TwelveData bugungi jonli holati: faqat kod izohlari va RTDB budget konfiguratsiyasi ko'rikdi, yangi so'rovlar yuborilmadi (budget sarflashni istamadik)."));
body.push(para([
  "Hisobot 13 bo'limda XAUUSD oqimini provayderdan canvasgacha to'liq hujjatlashtirdi, har bir xulosani kod dalillari bilan mustahkamladi va keyingi qadam (tuzatish fazasi) uchun ustuvorlik ro'yxatini qoldirdi. Audit rejimi butunlay saqlandi: git holatida hech qanday o'zgarish yo'q.",
], { after: 200 }));

/* ════════════════════ DOCUMENT ════════════════════ */
const pgSize = { width: 11906, height: 16838 };
const pgMargin = { top: 1440, bottom: 1440, left: 1701, right: 1417 };
function pageFooter() {
  return new Footer({
    children: [new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [new TextRun({ children: [PageNumber.CURRENT], size: 18, color: "808080", font: FONT_BODY })],
    })],
  });
}
function pageHeader() {
  return new Header({
    children: [new Paragraph({
      alignment: AlignmentType.RIGHT,
      border: { bottom: { style: BorderStyle.SINGLE, size: 2, color: P.accent, space: 4 } },
      children: [new TextRun({ text: "PHASE 66 - XAUUSD texnik auditi", size: 18, color: "808080", font: FONT_BODY })],
    })],
  });
}

const doc = new Document({
  styles: {
    default: {
      document: {
        run: { font: FONT_BODY, size: 24, color: "000000" },
        paragraph: { spacing: { line: 312 } },
      },
      heading1: { run: { font: FONT_HEAD, size: 32, bold: true, color: "000000" }, paragraph: { spacing: { before: 360, after: 160, line: 380 }, outlineLevel: 0 } },
      heading2: { run: { font: FONT_HEAD, size: 28, bold: true, color: "000000" }, paragraph: { spacing: { before: 240, after: 120, line: 340 }, outlineLevel: 1 } },
      heading3: { run: { font: FONT_HEAD, size: 24, bold: true, color: "000000" }, paragraph: { spacing: { before: 200, after: 100, line: 312 }, outlineLevel: 2 } },
    },
  },
  numbering: {
    config: [
      { reference: "rec-list", levels: [{ level: 0, format: LevelFormat.DECIMAL, text: "%1.", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 720, hanging: 360 } } } }] },
      { reference: "unv-list", levels: [{ level: 0, format: LevelFormat.DECIMAL, text: "%1.", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 720, hanging: 360 } } } }] },
    ],
  },
  sections: [
    { // Section 1: Cover
      properties: { page: { size: pgSize, margin: { top: 0, bottom: 0, left: 0, right: 0 } } },
      children: buildCoverR1({
        title: "XAUUSD texnik auditi",
        subtitle: "Ma'lumotlar manbalari, oqim arxitekturasi, aniqlik va kechikish tahlili - faqat audit, kod o'zgartirilmagan",
        englishLabel: "PHASE 66 TECHNICAL AUDIT",
        metaLines: [
          "Loyiha: InspireTrade - terminal chart feed",
          "Faza: PHASE 66 (audit-only)",
          "Sana: 2026-11-25",
          "Metod: kod tahlili + jonli provayder probe'lari + test to'plami",
        ],
        footerLeft: "InspireTrade",
        footerRight: "PHASE 66 / 2026",
        palette: P,
      }),
    },
    { // Section 2: TOC (Roman)
      properties: {
        type: SectionType.NEXT_PAGE,
        page: { size: pgSize, margin: pgMargin, pageNumbers: { start: 1, formatType: NumberFormat.UPPER_ROMAN } },
      },
      footers: { default: pageFooter() },
      children: [
        new Paragraph({
          alignment: AlignmentType.CENTER, spacing: { before: 480, after: 360, line: 400, lineRule: "atLeast" },
          children: [new TextRun({ text: "MUNDARIJA", bold: true, size: 32, font: FONT_HEAD })],
        }),
        new TableOfContents("Table of Contents", { hyperlink: true, headingStyleRange: "1-2" }),
        new Paragraph({
          spacing: { before: 200 },
          children: [new TextRun({ text: "Izoh: mundarija dala kodlari bilan yaratilgan. Tahrirdan keyin sahifa raqamlarini yangilash uchun mundarijaga o'ng tugma bosib 'Update Field' tanlang.", italics: true, size: 18, color: "888888", font: FONT_BODY })],
        }),
        new Paragraph({ children: [new PageBreak()] }),
      ],
    },
    { // Section 3: Body (Arabic, start 1)
      properties: {
        type: SectionType.NEXT_PAGE,
        page: { size: pgSize, margin: pgMargin, pageNumbers: { start: 1, formatType: NumberFormat.DECIMAL } },
      },
      headers: { default: pageHeader() },
      footers: { default: pageFooter() },
      children: body,
    },
  ],
});

Packer.toBuffer(doc).then((buf) => {
  fs.writeFileSync("/home/z/my-project/download/PHASE66_XAUUSD_audit.docx", buf);
  console.log("DOCX written:", buf.length, "bytes");
});
