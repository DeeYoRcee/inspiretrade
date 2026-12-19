/**
 * P189 — INSPIRETRADE Pre-Launch Technical Audit report (.docx).
 * English deliverable (the audit request language). Cover recipe R2
 * (Double-Rule Frame) + IG-1 Ink-Gold palette (finance), 3-section
 * page numbering (cover / TOC roman / body arabic), TOC + post-checks.
 */
const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell,
  Header, Footer, PageNumber, NumberFormat, AlignmentType, HeadingLevel,
  WidthType, BorderStyle, ShadingType, TableLayoutType, TableOfContents,
  PageBreak, SectionType,
} = require("docx");
const fs = require("fs");

// ── palette IG-1 (Ink Gold — finance) ────────────────────────────────
const P = {
  bg: "1A1A1A", primary: "2B2B2B", accent: "D4AF37",
  cover: { titleColor: "F5E9C9", subtitleColor: "C9B77E", metaColor: "9C8B55", footerColor: "7A6C3F" },
  table: { headerBg: "2B2B2B", headerText: "F5E9C9", accentLine: "D4AF37", innerLine: "E3DCC8", surface: "FAF7EC" },
};

const allNoBorders = {
  top: { style: BorderStyle.NONE }, bottom: { style: BorderStyle.NONE },
  left: { style: BorderStyle.NONE }, right: { style: BorderStyle.NONE },
  insideHorizontal: { style: BorderStyle.NONE }, insideVertical: { style: BorderStyle.NONE },
};
const noBorders = {
  top: { style: BorderStyle.NONE }, bottom: { style: BorderStyle.NONE },
  left: { style: BorderStyle.NONE }, right: { style: BorderStyle.NONE },
};

function safeText(v, ph) {
  if (v === undefined || v === null || v === "" || String(v) === "NaN" || String(v) === "undefined") return ph || "[n/a]";
  return String(v);
}

// English-aware title layout (ascii chars ≈ pt × 11 twips wide)
function calcTitleLayoutEn(title, maxWidthTwips, preferredPt = 40, minPt = 24) {
  let titlePt = preferredPt;
  while (titlePt >= minPt) {
    if (title.length * titlePt * 11 <= maxWidthTwips) break;
    titlePt -= 2;
  }
  return { titlePt, titleLines: [title] };
}

// ── Cover recipe R2 (Double-Rule Frame) ──────────────────────────────
function buildCoverR2(config) {
  const padL = 1400, padR = 1400;
  const { titlePt, titleLines } = calcTitleLayoutEn(config.title, 11906 - padL - padR, 40, 24);
  const titleSize = titlePt * 2;
  const thickBorder = { style: BorderStyle.SINGLE, size: 18, color: P.accent, space: 20 };
  const children = [];

  children.push(new Paragraph({
    indent: { left: padL - 400, right: padR - 400 }, spacing: { before: 1200, after: 200 },
    border: { top: thickBorder }, children: [],
  }));
  children.push(new Paragraph({ spacing: { before: 1800 } }));
  if (config.englishLabel) {
    children.push(new Paragraph({
      alignment: AlignmentType.CENTER, spacing: { after: 500 },
      children: [new TextRun({ text: config.englishLabel.split("").join("  "), size: 18, color: P.accent, font: { ascii: "Calibri" }, characterSpacing: 40 })],
    }));
  }
  for (let i = 0; i < titleLines.length; i++) {
    children.push(new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: i < titleLines.length - 1 ? 80 : 300, line: Math.ceil(titlePt * 23), lineRule: "atLeast" },
      children: [new TextRun({ text: titleLines[i], size: titleSize, bold: true, color: P.cover.titleColor, font: { eastAsia: "SimHei", ascii: "Arial" } })],
    }));
  }
  if (config.subtitle) {
    children.push(new Paragraph({
      alignment: AlignmentType.CENTER, spacing: { after: 400 },
      children: [new TextRun({ text: config.subtitle, size: 24, color: P.cover.subtitleColor, font: { eastAsia: "Microsoft YaHei", ascii: "Arial" } })],
    }));
  }
  children.push(new Paragraph({ spacing: { before: 1200 } }));
  for (const line of (config.metaLines || [])) {
    children.push(new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 100, line: Math.ceil(18 * 23), lineRule: "atLeast" },
      children: [new TextRun({ text: safeText(line), size: 36, color: P.cover.metaColor, font: { eastAsia: "Microsoft YaHei", ascii: "Arial" } })],
    }));
  }
  children.push(new Paragraph({ spacing: { before: 2000 } }));
  children.push(new Paragraph({
    alignment: AlignmentType.CENTER,
    indent: { left: padL - 400, right: padR - 400 }, spacing: { before: 200 },
    border: { bottom: thickBorder },
    children: [new TextRun({ text: safeText(config.footerRight), size: 18, color: P.cover.footerColor, font: { ascii: "Arial" } })],
  }));

  return [new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    layout: TableLayoutType.FIXED,
    borders: allNoBorders,
    rows: [new TableRow({
      height: { value: 16838, rule: "exact" },
      children: [new TableCell({ shading: { type: ShadingType.CLEAR, fill: P.bg }, borders: noBorders, children })],
    })],
  })];
}

// ── body helpers ──────────────────────────────────────────────────────
const EN = { ascii: "Times New Roman", eastAsia: "Times New Roman" };

function h1(text) {
  return new Paragraph({
    heading: HeadingLevel.HEADING_1, spacing: { before: 360, after: 180, line: 312 },
    children: [new TextRun({ text, bold: true, size: 32, color: P.primary, font: EN })],
  });
}
function h2(text) {
  return new Paragraph({
    heading: HeadingLevel.HEADING_2, spacing: { before: 260, after: 140, line: 312 },
    children: [new TextRun({ text, bold: true, size: 28, color: P.primary, font: EN })],
  });
}
function body(text, opts = {}) {
  return new Paragraph({
    alignment: AlignmentType.JUSTIFIED, spacing: { after: 120, line: 312 },
    children: [new TextRun({ text, size: 24, color: "000000", font: EN, ...opts })],
  });
}
function bullet(text) {
  return new Paragraph({
    alignment: AlignmentType.LEFT, spacing: { after: 80, line: 312 }, indent: { left: 360, hanging: 200 },
    children: [
      new TextRun({ text: "\u2022  ", size: 24, color: P.accent, font: EN, bold: true }),
      new TextRun({ text, size: 24, color: "000000", font: EN }),
    ],
  });
}
function mono(text) {
  return new TextRun({ text, size: 20, color: "444444", font: { ascii: "Courier New", eastAsia: "Courier New" } });
}

const cellMargins = { top: 70, bottom: 70, left: 120, right: 120 };
function infoTable(rows) {
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: { style: BorderStyle.SINGLE, size: 4, color: P.table.accentLine },
      bottom: { style: BorderStyle.SINGLE, size: 4, color: P.table.accentLine },
      left: { style: BorderStyle.NONE }, right: { style: BorderStyle.NONE },
      insideHorizontal: { style: BorderStyle.SINGLE, size: 1, color: P.table.innerLine },
      insideVertical: { style: BorderStyle.NONE },
    },
    rows: rows.map(([label, value], i) => new TableRow({
      cantSplit: true,
      children: [
        new TableCell({
          width: { size: 22, type: WidthType.PERCENTAGE },
          shading: { type: ShadingType.CLEAR, fill: P.table.surface },
          margins: cellMargins,
          children: [new Paragraph({ spacing: { line: 276 }, children: [new TextRun({ text: label, bold: true, size: 20, color: P.primary, font: EN })] })],
        }),
        new TableCell({
          width: { size: 78, type: WidthType.PERCENTAGE },
          margins: cellMargins,
          children: value instanceof Paragraph
            ? [value] // a pre-built body() paragraph lands directly in the cell
            : [new Paragraph({ spacing: { line: 276 }, children: (Array.isArray(value) ? value : [value]).map((v) =>
                typeof v === "string"
                  ? new TextRun({ text: safeText(v), size: 20, color: "222222", font: EN })
                  : v,
              ) })],
        }),
      ],
    })),
  });
}
function sevTag(text) {
  return new Paragraph({
    keepNext: true, spacing: { before: 240, after: 100 },
    border: { left: { style: BorderStyle.SINGLE, size: 14, color: P.accent, space: 8 } },
    indent: { left: 120 },
    children: [new TextRun({ text: "  " + text, bold: true, size: 24, color: P.primary, font: EN })],
  });
}
function finding(id, title, evidence, why, fix, prod, status) {
  return [
    h2(id + " \u2014 " + title),
    infoTable([
      ["Evidence", [mono(evidence)]],
      ["Why it matters", body(why)],
      ["Recommended fix", body(fix)],
      ["Affects production users", body(prod)],
      ["Status", body(status)],
    ]),
    new Paragraph({ spacing: { after: 120 }, children: [] }),
  ];
}

// ── content data ──────────────────────────────────────────────────────
const CRITICAL = [
  ["C1", "Partner Banner Studio generation is down in production \u2014 missing ZAI_TOKEN environment variable",
    "api/_src/referral/partner-banner-generate.ts:55-71 (loadImageConfig reads ZAI_BASE_URL/ZAI_API_KEY/ZAI_TOKEN); local provider contract test on 2026-12-19: POST {baseUrl}/images/generations WITHOUT the token header \u2192 HTTP 401 {\"error\":\"missing X-Token header\"}; WITH the token \u2192 HTTP 200 + image payload. P189 added the explicit 503 GEN_TOKEN_MISSING mapping (lines 98-105).",
    "Every approved partner who presses Generate gets a failure. The provider requires the X-Token header; the code only sends it when cfg.token exists \u2014 on Vercel that means the ZAI_TOKEN environment variable. This is the exact root cause of the owner report \u201cBanner Studio generate qilish ishlamayapti\u201d.",
    "Add ZAI_TOKEN to the Vercel production environment (owner action, one minute) and redeploy. No code change is needed; the P189 error message now names the missing variable explicitly instead of a generic provider error.",
    "Yes \u2014 the feature is fully broken for every partner.", "OPEN \u2014 owner environment action required (code side already hardened and deployed)."],
];
const HIGH = [
  ["H1", "402pay webhook dedupe marker is written BEFORE settlement runs",
    "api/_src/wallet/index.ts:100-105 \u2014 payEvents/{eventId} is set({at}) first, then settle402Event(event) executes; a thrown settlement error leaves the marker behind and the provider\u2019s ~28h retries short-circuit at line 103 with \u201calready-processed\u201d.",
    "If createAccount / the deposit credit throws after the marker write, a genuinely paid prop purchase or deposit stays pending forever \u2014 money taken, product not delivered \u2014 and only the provider retry (already suppressed) would have fixed it.",
    "Write payEvents/{eventId} only AFTER settle402Event succeeds (or delete the marker in the catch), and add an owner manual-settle tool for payments/{uid}.",
    "Yes \u2014 support/refund load, no fraud vector.", "OPEN"],
  ["H2", "decrementAmount can commit without deducting under a concurrent write",
    "api/_src/lib/firebase.ts:270-286 \u2014 the insufficient branch returns the value unchanged; per this codebase\u2019s own P119/P150 notes an unchanged-value RTDB transaction still COMMITS, and the post-check only catches after == before (line 282).",
    "A concurrent decrement between the read and the commit lets a withdrawal reserve or wallet prop purchase proceed with NO funds actually reserved; the admin can then approve and pay out. Rare, but a direct money-integrity hole.",
    "Stamp a unique token inside the transaction and verify it after commit (the partner-withdraw pattern in api/_src/referral/partner.ts:236-244).",
    "Yes \u2014 near-simultaneous requests only.", "OPEN"],
  ["H3", "publicProfiles ceo/vip flags are self-writable",
    "database.rules.json:154-159 \u2014 .ceo and .vip validate isBoolean only; client gates premium cosmetics on profile.ceo (client/src/components/profile/FramePickerDialog.tsx:48, BackgroundPickerDialog.tsx:47) and shows the CEO badge (ProfilePresentation.tsx:109,190).",
    "Any user can flip their own public profile to ceo:true / vip:true and unlock the CEO-only Sovereign Crest ring and premium backgrounds for free, and impersonate the owner badge on public profiles. (The actual equip is still server-gated for the CEO frame, but the picker and badge display leak.)",
    "Validate .ceo/.vip against the server-owned users/$uid snapshot in the rules (mirror the frame/ring rule pattern), or drop them from the client-writable surface.",
    "Yes \u2014 cosmetic gating + impersonation.", "OPEN"],
  ["H4", "publicProfiles traderXp is owner-writable with only a >=0 bound",
    "database.rules.json:222-224; the publish flow re-derives XP from the server economy (client/src/hooks/use-public-profile.ts:28-33) but the rules never enforce it.",
    "A user can forge an arbitrary displayed level/XP on the leaderboard and public profiles. Display-only, but it directly poisons trust in the public leaderboard once marketing starts.",
    "Validate traderLevel/traderXp against economy/$uid/xp in the rules, or make the fields server-derived only.",
    "Yes \u2014 leaderboard/profile display only.", "OPEN"],
  ["H5", "No rate limiting on wallet/economy/admin write endpoints",
    "api/_src/lib/rate-limit.ts exists (in-process sliding window) but is wired only into trading routes (api/_src/trading/index.ts:89-101); wallet, whop, economy, admin and referral endpoints run unauthenticated-rate-unlimited.",
    "Bots can hammer deposit/withdrawal/order endpoints (quota/cost abuse, DB hot paths). Idempotency blunts the damage but not the traffic.",
    "Add a limiter (or Vercel-edge/Upstash) on /api/wallet, /api/whop and /api/referral write actions; keep the trading table as is.",
    "Yes \u2014 abuse/cost exposure.", "OPEN"],
  ["H6", "Market orders silently drop the trailing-stop parameter",
    "api/_src/trading/store.ts placeOrder() market branch, lines 1487-1494 \u2014 the position object omits tsPct, while the pending branch (line 1517) and fills (line 410) carry it; the route forwards tsPct for all order kinds (route-bodies.ts:44).",
    "A trailing stop requested on a market order (the most common kind) silently no-ops; the user believes a risk feature is active when it is not.",
    "Add tsPct: Math.min(10, Math.max(0, Number(req.tsPct) || 0)) to the market-position object.",
    "Yes \u2014 latent risk-feature bug.", "OPEN"],
  ["H7", "Legacy domains serve full content with no 301 redirects",
    "vercel.json has no redirects block; LegacyDomainBanner.tsx only shows a notice banner on inspiretrade.vercel.app / freetradejournal.gt.tc.",
    "Before paid advertising the canonical inspiretrade.app competes with duplicate-content legacy hosts; link equity does not consolidate and crawlers can index stale copies.",
    "Add vercel.json redirects: legacy hostnames \u2192 https://inspiretrade.app (301, preserve path).",
    "Yes \u2014 SEO only, not UX.", "OPEN"],
];
const MEDIUM = [
  ["M1", "closeAll aborts entirely when one symbol is unquotable", "api/_src/trading/store.ts:1722-1725 \u2014 requireQuote throws inside the loop while the breach/stop-out paths deliberately skip-and-record (store.ts:327-343).", "During a provider outage the manual flatten fails exactly when users need it most.", "Reuse the skip+evaluation_skipped pattern for unquotable symbols in closeAll.", "Yes", "OPEN"],
  ["M2", "Level-30 free prop reward is unreachable for some users", "api/_src/lib/xp-server.ts:163-165 grants freeProp30 only inside grantXpOnce level-ups; the daily-claim transaction (api/_src/rewards/claim.ts:322-388) bypasses grantXpOnce, so daily-claim-only users and pre-P102 level-30+ users never receive the promised $10K account.", "A promised reward silently missing for a visible user segment.", "Add the freeProp30 check to autoGrantPropRewards / the prop-reward sync path.", "Yes", "OPEN"],
  ["M3", "Daily-claim VIP boost ignores tiers (flat 1.5\u00d7)", "api/_src/rewards/claim.ts:318-320 computes dailyTier but line 362 still calls boostedXp(..., isVip) \u2014 every VIP gets 1.5\u00d7 instead of the tier multiplier (Pro 1.2\u00d7).", "User-favorable over-grant; the P183 tier system is silently bypassed on the most common XP source.", "Use boostedXpByTier(XP_RULES.dailyClaim.xp, dailyTier).", "Yes", "OPEN"],
  ["M4", "VIP balance purchase: debit runs before the duplicate check \u2014 double-click race can overcharge once", "api/_src/whop/balance-buy.ts:62-98 \u2014 two concurrent submits of the same tier both pass the profile read and both debit; the refund path only triggers once the profile already shows the plan.", "One overcharge with no extra entitlement; support ticket.", "Do the duplicate check + debit in ONE transaction (or an orderKey-style claim) before crediting.", "Yes \u2014 double-click race only", "OPEN"],
  ["M5", "Webhook-settled deposits/prop purchases are silent", "api/_src/wallet/orders.ts:568-627 \u2014 the 402pay settle branches write no pushNotif and no supportInbox entry, unlike the wallet rail (orders.ts:130-136).", "A card-funded user sees nothing until they reload the wallet; support chat gets no event.", "Add pushNotif + supportInbox post-settle (mirror the wallet rail).", "Yes \u2014 UX/ops", "OPEN"],
  ["M6", "partnerCommissions queries need .indexOn \u2014 deployed rules lag the repo", "api/_src/referral/partner.ts:83, partner-ledger.ts:116 and admin/partners.ts:330 run orderByChild(\u201cpartnerUid\u201d); grep of database.rules.json finds zero .indexOn entries; alerts-cron.ts:135-137 already warns deployed rules lag the repo.", "Without the index the commission history reads fail (swallowed by .catch) and the lazy 72h pending\u2192available promotion stalls silently.", "Add \u201cpartnerCommissions\u201d: {\".indexOn\": \"partnerUid\"} and deploy the rules; verify a partner history call at runtime.", "Yes \u2014 partners", "OPEN \u2014 verify at runtime first"],
  ["M7", "Delayed Yahoo quotes are executable for non-FX instruments", "api/_src/trading/prices.ts:160-162 + store.ts:345-354 \u2014 FX majors falling back to Yahoo are refused, but indices/NZDUSD-class symbols run on live:false Yahoo (up to ~15 min delayed) and execute with only a warning alert.", "SL/TP on indices can fill at stale prices; documented/intentional, but users never see it.", "Surface a user-visible DELAYED badge on affected symbols (optional).", "Yes \u2014 indices users", "OPEN \u2014 product decision"],
  ["M8", "Unverified accounts can transact", "Email verification gates the UI (AppLayout \u2192 VerifyEmailScreen) but no server endpoint checks emailVerified; signup has no captcha (AuthPage sends the verification mail at AuthPage.tsx:359).", "Throwaway unverified accounts can use deposit rails; mitigated by server-owned economy + manual P2P approval.", "Require verified email on money endpoints server-side.", "Yes", "OPEN"],
  ["M9", "Chat VIP stamp is client-side", "client/src/components/GlobalChat.tsx:353 sets vip:true from the client\u2019s own premium check; rules allow any boolean (database.rules.json:311-313).", "Any user can post VIP-styled chat messages \u2014 cosmetic deception only.", "Strip/validate vip server-side on chat write.", "Yes \u2014 cosmetics", "OPEN"],
];
const LOW = [
  ["L1", "orderKeyGuard is check-then-set, not a transaction", "api/_src/wallet/orders.ts:91-97 \u2014 two concurrent same-key requests can both pass; the client always sends a fresh UUID so only replays are protected today.", "Make the claim an RTDB transaction.", "Unlikely; network-retry protection already works", "OPEN"],
  ["L2", "Admin VIP gift XP marker/value mismatch", "api/_src/admin/grant-vip.ts:79 uses marker \u201cfirst\u201d + flat 2000 for any tier; Whop purchases use first:{tier} \u2014 a gifted user re-purchasing the same tier via Whop grants again.", "Align to first:{tier} + TIER_INITIAL_XP[tier].", "Edge case; owner tooling", "OPEN"],
  ["L3", "No per-day withdrawal cap / pending-request cap", "api/_src/wallet/withdraw.ts:22-44 enforces only the $10 minimum; every payout is manually admin-approved, which blunts the risk.", "Add an optional daily cap + one pending request at a time.", "No \u2014 manual approval gate", "OPEN"],
  ["L4", "No lot-step normalization on placement", "shared/trading-engine.ts:315-316 bounds 0.01-100 but does not round to the 0.01 step (0.015 accepted); partial close can leave dust below MIN_LOTS.", "Round lots to 0.01 in placeOrder.", "Edge cases", "OPEN"],
  ["L5", "402pay webhook timestamp freshness unchecked", "api/_src/wallet/pay402-core.ts:76-95 verifies HMAC but never validates the age of webhook-timestamp; settlement idempotency bounds the impact.", "Reject timestamps older than ~5 minutes (the Whop webhook already does this).", "No \u2014 defense in depth", "OPEN"],
  ["L6", "No direct support email in the privacy policy", "client/src/pages/LegalPages.tsx:190-192 \u2014 privacy contact says \u201copen Support chat\u201d; no mailto anywhere.", "Add a contact email to privacy-policy \u00a78.", "No", "OPEN"],
  ["L7", "Public partner click counter has no rate limit", "api/_src/referral/partner.ts:45-65 (unauthenticated) \u2014 stats inflatable.", "rateLimit() the endpoint.", "No \u2014 cosmetic stats", "OPEN"],
  ["L8", "Cosmetic code hygiene", "Stale comments (orders.ts:184 cites the old XP table; LegacyDomainBanner.tsx:10 still says inspiretrade.site), dead vars (claim.ts:318 dailyTier used at :362? \u2014 see M3), unused numOrNull in trading/index.ts:243.", "Sweep in a cleanup pass.", "No", "OPEN"],
];

// verified-working inventory (per requested area)
const AREAS = [
  ["1. Trading terminal", "WORKING \u2014 server-authoritative execution (evaluate-first Firestore transactions, quotes re-fetched per retry, store.ts:1392-1537); durable requestIds idempotency in-tx (1423-1436); SL/TP side-conservative with tick snapping (trading-engine.ts:267-277, store.ts:1640-1649); three independent evaluation drivers (24/7 cron lease chain + 10s client heartbeat + per-mutation); honest quote health (stale FX refused, gold-api dead \u2192 no quote, store.ts:168-184); XAUUSD/XAUUSDT spec consistent (shared/terminal.ts:62,71). Phone terminal ships bottom-sheets, ExecutionBar, FAB rail. Findings H6, M1, M7, L4."],
  ["2. Prop purchases", "WORKING \u2014 all three rails (wallet / 402pay card / P2P) are server-priced from computePropPriceUsd (shared/wallet.ts:36-39), never client-named; XP grant uses the P188 size table {5K:50 \u2026 200K:2000} \u00d7 1.2 with the real payment/order id as the idempotency key on every rail (orders.ts:187-189, 606-608; deposits.ts:247-249); accounts created only after verified settlement or owner approval; pending checkouts resumable (orders.ts:428-463). Findings L1; webhook marker order \u2192 H1."],
  ["3. Deposits & withdrawals", "WORKING core \u2014 fail-closed HMAC (pay402-core.ts:76-95), event dedupe + exclusive settleClaim (orders.ts:477-544), mismatch parking instead of auto-credit (524-540), P2P approve/reject atomic with exactly-once credit stamp (admin/deposits.ts:224-301), withdrawals reserve-then-settle with exactly-once refund (withdraw.ts:49-67, admin/withdrawals.ts:121-241), owner panel + support chat cross-posted. Findings H1, H2, M5, L3, L5."],
  ["4. Partner program", "WORKING \u2014 7% commission (partner-core.ts:27,40-44) with deterministic set-once rows sha256(source:artifactId) (partner-ledger.ts:54-88); 30-day attribution enforced server-side from adminAuth accountCreatedAt (shared/referral.ts:23,54-76, referral/index.ts:285-291); atomic promo-code claims with reserved/offensive lists; partner withdrawals exactly-once with unconditional reject-refund (admin/partners.ts:63-83). Findings M6, L7."],
  ["5. Levels & rewards", "WORKING \u2014 grantXpOnce re-checks markers inside the same economy transaction (xp-server.ts:77-98); level bundles applied in-tx (level-rewards.ts:29-60); L20/30/40/50 prop rewards exclusive-claimed (claim.ts:50-110); L30 free account transactional (xp-server.ts:192-196). Findings M2, M3; stale __xpGained cosmetics."],
  ["6. Security", "WORKING core \u2014 default-deny Firestore (firestore.rules:15-38); RTDB money paths client-unwritable (database.rules.json:274-360); one admin gate with role matrix + audit (trading/index.ts:305-314, admin.ts:141-199); Whop webhook HMAC + 5-min freshness + processed-marker only on success (webhook-core.ts:224-270, webhook.ts:236-294); no secrets in the client bundle. Findings H3, H4, H5, M8, M9."],
  ["7. User experience", "WORKING \u2014 sign in / sign up / forgot-password (AuthPage.tsx:629-718) + email verification gate + friendly error mapping (:373-390); destructive toasts on server errors; support inbox chat + Telegram/Instagram contact in the navbar; mobile terminal bottom-sheets. Findings M5, M8."],
  ["8. SEO & branding", "WORKING \u2014 robots.txt disallows private routes; sitemap.xml 23+ URLs with fresh lastmod incl. legal pages; index.html canonical + OG + Twitter + JSON-LD; per-route prerendered HTML with self-canonicals (scripts/p185-prerender-seo.mjs); full favicon set + og-image. Finding H7 (legacy 301s); P104 sitemap test is a known stale expectation."],
  ["9. Legal & readiness", "WORKING \u2014 /terms, /privacy-policy (GDPR rights), /risk-disclaimer (non-broker + payment-processor clauses) in the footer and sitemap (LegalPages.tsx:50-52,87,153,202); pricing rendered from the single PLAN_CATALOG with monthly/yearly toggle. Finding L6 (contact email)."],
];

// ── document assembly ────────────────────────────────────────────────
const header = new Header({
  children: [new Paragraph({
    alignment: AlignmentType.CENTER, spacing: { after: 60 },
    border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: P.accent, space: 4 } },
    children: [new TextRun({ text: "INSPIRETRADE \u2014 Pre-Launch Technical Audit", size: 16, color: "888888", font: EN })],
  })],
});
const footerOf = () => new Footer({
  children: [new Paragraph({
    alignment: AlignmentType.CENTER,
    children: [new TextRun({ children: [PageNumber.CURRENT], size: 18, color: "888888", font: EN })],
  })],
});

const bodyChildren = [];
bodyChildren.push(h1("1. Executive Summary and Launch-Readiness Verdict"));
bodyChildren.push(body("This audit inspected the live production application (https://inspiretrade.app), the repository (DeeYoRcee/inspiretrade), the Firebase configuration (Firestore + RTDB rules), the serverless API surface, the test suite and the payment/XP/partner workflows. Every finding below carries file-level evidence; nothing is speculative. The audit was performed on the state deployed at commit 52df85b (2026-12-19), which already contains the P187/P188/P189 owner-requested fixes \u2014 including the rebuilt serverless bundle that resolves the false \u201cNot enough USD\u201d VIP balance bug."));
bodyChildren.push(body("Overall verdict: the platform is structurally sound for launch. The money paths are server-authoritative end to end, every XP and commission grant is transactional and idempotent, the payment webhooks verify signatures fail-closed, and the trading engine has a real quote-freshness contract. One feature is hard-down in production (Partner Banner Studio, a missing environment variable \u2014 C1), and seven HIGH items should be closed before paid advertising. No CRITICAL code vulnerability was found in the audited surface."));
bodyChildren.push(sevTag("VERDICT: CONDITIONAL GO"));
bodyChildren.push(bullet("Accept real customers NOW after C1 (one Vercel environment variable) and a manual verification pass of the payment rails."));
bodyChildren.push(bullet("Start paid advertising after the seven HIGH items (H1-H7) are closed \u2014 they are small, surgical changes."));
bodyChildren.push(bullet("MEDIUM/LOW items are post-launch quality work; nothing there blocks revenue."));
bodyChildren.push(body("Smallest practical pre-advertising task list: (1) set ZAI_TOKEN on Vercel and verify one banner generation; (2) reorder the payEvents marker after settlement (H1); (3) token-check decrementAmount (H2); (4) tighten publicProfiles ceo/vip/traderXp rules (H3+H4); (5) rate-limit wallet/whop/referral writes (H5); (6) carry tsPct on market orders (H6); (7) add legacy-domain 301 redirects (H7). Each is a one-file change except H3/H4 (rules) and H5 (limiter wiring)."));

bodyChildren.push(h1("2. Scope, Method and Evidence Standard"));
bodyChildren.push(body("Four parallel inspection tracks covered: (a) trading-terminal reliability \u2014 order placement, SL/TP, quote pipeline, candles, persistence, desktop and mobile shells; (b) prop-account purchases and the XP/levels economy \u2014 every purchase rail, every XP source, duplicate-callback protection; (c) deposits, withdrawals, P2P, the owner panel and the partner program; (d) security rules, authorization, secrets exposure, abuse protection, UX flows, SEO/branding and legal pages. The live site was additionally exercised end-to-end: a fresh production account was created through the public identity API and the VIP balance purchase path was probed (correct 402 INSUFFICIENT_BALANCE with a zero balance \u2014 verifying the rebuilt serverless bundle actually serves the P187-R1 debit logic); the image-generation provider contract was reproduced locally (401 \u201cmissing X-Token header\u201d without the token, 200 with it \u2014 proving the C1 root cause); and the client UI was verified on desktop and 390-px phone viewports (terminal picker sheets, premium scroll, certificate A4 scaling, landing hero)."));
bodyChildren.push(body("Evidence standard: every finding cites the exact file and line numbers, quotes the mechanism, states whether production users are affected, and records whether the code is already working correctly. Findings the auditors could not reproduce are marked as verification-first (M6). Stale historical test expectations (the P104-P184 test set) are acknowledged as known-obsolete owner decisions and excluded from defect counting."));

bodyChildren.push(h1("3. CRITICAL \u2014 Must Fix Before Accepting Real Customers"));
for (const f of CRITICAL) bodyChildren.push(...finding(...f));

bodyChildren.push(h1("4. HIGH \u2014 Should Fix Before Paid Advertising"));
for (const f of HIGH) bodyChildren.push(...finding(...f));

bodyChildren.push(h1("5. MEDIUM \u2014 Important Improvements"));
for (const f of MEDIUM) bodyChildren.push(...finding(...f));

bodyChildren.push(h1("6. LOW \u2014 Can Be Completed After Launch"));
for (const f of LOW) bodyChildren.push(...finding(...f));

bodyChildren.push(h1("7. Verified Strengths (Working Correctly)"));
bodyChildren.push(bullet("Server-authoritative money: RTDB rules deny client writes to economy/inventory/claims/orders/payments/withdrawals/depositRequests; Firestore is default-deny; every credit/refund stamp lives inside the same atomic transaction (admin/deposits.ts:278-289, admin/withdrawals.ts:217-227, admin/partners.ts:63-83)."));
bodyChildren.push(bullet("One idempotent XP engine: grantXpOnce re-checks markers inside the transaction, the VIP multiplier is read server-side, and the prop-purchase/trade-profit keys are real payment and trade ids \u2014 replays can never double-credit."));
bodyChildren.push(bullet("Fail-closed payment perimeter on both providers: 402pay HMAC over the raw body with constant-time compare; Whop HMAC + 5-minute freshness + live membership re-fetch + processed-marker only after success."));
bodyChildren.push(bullet("Trading integrity: evaluate-first transactions with quotes re-fetched per retry, requestIds idempotency, stale-quote refusal, side-conservative SL/TP, three redundant evaluation drivers."));
bodyChildren.push(bullet("Operational honesty: resumable settlement/withdrawal rows, verbatim provider-fee recording, ledger events on financial operations, bilingual user notifications on admin actions."));
bodyChildren.push(bullet("Launch hygiene already in place: canonical + OG + JSON-LD + prerendered route HTML, legal pages in the sitemap, full favicon set, mobile terminal parity via bottom sheets."));

bodyChildren.push(h1("8. Area-by-Area Status (Audit Request Mapping)"));
for (const [area, text] of AREAS) {
  bodyChildren.push(sevTag(area));
  bodyChildren.push(body(text));
}

bodyChildren.push(h1("9. Deployment Notes Recorded During This Audit Session"));
bodyChildren.push(body("Two owner-reported production bugs were forensically resolved in the same working session (commits bf2c79b and 52df85b, both deployed and verified): (1) the false \u201cNot enough USD\u201d VIP balance error \u2014 root cause: the deployed api/whop.js serverless bundle predated the P187-R1 debit fix (the old after>=before comparison answered 402 for funded users); rebuilding and deploying the bundle fixed it, confirmed by the live 402-with-zero-balance probe and the 11-case handler test suite (tests/p189-vip-balance-upgrade.test.ts: exact-price purchases on every tier and interval, PRO\u2192PRO+/PREMIUM and PRO+\u2192PREMIUM upgrades replacing the old tier in place, one effective active tier, duplicate purchase 409 + refund, inert failed requests, monthly/yearly renewal windows). (2) The VIP upgrade semantics \u2014 buying a different tier replaces the old one in place (profile fields + the single whopMemberships node are the only subscription state), preserving existing pricing, Whop checkout URLs, benefit grants and the monthly/yearly recurring-XP distinction."));
bodyChildren.push(body("Implementation of the findings in this report is intentionally NOT performed: per the audit brief, fixes wait for owner approval."));

// sections
const doc = new Document({
  styles: {
    default: {
      document: { run: { font: EN, size: 24, color: "000000" } },
    },
  },
  sections: [
    { // cover — no header/footer, zero margins
      properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 0, bottom: 0, left: 0, right: 0 } } },
      children: buildCoverR2({
        title: "INSPIRETRADE",
        subtitle: "Pre-Launch Technical Audit \u2014 Evidence-Based Prioritized Report",
        englishLabel: "CONFIDENTIAL \u00b7 OWNER COPY",
        metaLines: [
          "Production: https://inspiretrade.app",
          "Repository: DeeYoRcee/inspiretrade",
          "Audited state: commit 52df85b \u00b7 19 December 2026",
          "Prepared for: CEO / Owner",
        ],
        footerRight: "INSPIRETRADE \u00b7 Pre-Launch Audit \u00b7 December 2026",
      }),
    },
    { // TOC — roman numerals
      properties: {
        type: SectionType.NEXT_PAGE,
        page: { size: { width: 11906, height: 16838 }, margin: { top: 1440, bottom: 1440, left: 1701, right: 1417 }, pageNumbers: { start: 1, formatType: NumberFormat.LOWER_ROMAN } },
      },
      headers: { default: header },
      footers: { default: footerOf() },
      children: [
        new Paragraph({
          alignment: AlignmentType.CENTER, spacing: { before: 480, after: 360 },
          children: [new TextRun({ text: "Table of Contents", bold: true, size: 32, font: EN, color: P.primary })],
        }),
        new TableOfContents("Table of Contents", { hyperlink: true, headingStyleRange: "1-2" }),
        new Paragraph({
          spacing: { before: 200 },
          children: [new TextRun({ text: "Note: this Table of Contents is generated via field codes. After editing, right-click it and choose \u201cUpdate Field\u201d to refresh page numbers.", italics: true, size: 18, color: "888888", font: EN })],
        }),
      ],
    },
    { // body — arabic from 1
      properties: {
        type: SectionType.NEXT_PAGE,
        page: { size: { width: 11906, height: 16838 }, margin: { top: 1440, bottom: 1440, left: 1701, right: 1417 }, pageNumbers: { start: 1, formatType: NumberFormat.DECIMAL } },
      },
      headers: { default: header },
      footers: { default: footerOf() },
      children: bodyChildren,
    },
  ],
});

Packer.toBuffer(doc).then((buf) => {
  fs.writeFileSync("/home/z/my-project/download/INSPIRETRADE-Pre-Launch-Technical-Audit.docx", buf);
  console.log("audit docx written:", buf.length, "bytes");
});
