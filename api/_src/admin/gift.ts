/**
 * POST /api/admin?action=gift   (owner only)
 * Body: { uid?: string, username?: string, coins?: number, cases?: number, goldCases?: number, tradingCases?: number, note?: string }
 * Grants INSP coins and/or cases to a user. Owner-facing tool for deposits
 * processed manually (Telegram payments), gifts and the owner panel spawn.
 */
import { handle, requireAdmin, assertPost, rtdb, HttpError, logLedger } from "../lib/firebase";
import { createAccount } from "../trading/store";
import { getPlatformSettings } from "../lib/platform";
import { pushNotif } from "../lib/notify";

export default handle(async (req, res) => {
  assertPost(req);
  const admin = await requireAdmin(req);

  const body = typeof req.body === "string" ? safeParse(req.body) : req.body || {};
  const coins = Math.floor(Number(body.coins) || 0);
  const cases = Math.floor(Number(body.cases) || 0);
  const goldCases = Math.floor(Number(body.goldCases) || 0);
  // Phase 32: the Trading Case ($25,000 account puzzle) is grantable too.
  const tradingCases = Math.floor(Number(body.tradingCases) || 0);
  const note = String(body.note || "").slice(0, 200);
  // P248f (owner) — gift a PREPARED PROP ACCOUNT to any username: the owner
  // builds the challenge (size + optional kind/label) and the server creates
  // it directly (the client-facing challenge-creation path stays closed).
  // rules, when sent, go through the store's own sanitizeRules — the backend
  // independently validates every field.
  const prop = body.prop && typeof body.prop === "object" ? body.prop : null;
  if (!prop && coins === 0 && cases <= 0 && goldCases <= 0 && tradingCases <= 0) {
    throw new HttpError(400, "INVALID_AMOUNT", "Provide a positive coins and/or cases amount");
  }

  // Resolve target: direct uid or username key from the usernames map.
  let targetUid = String(body.uid || "").trim();
  if (!targetUid) {
    const username = String(body.username || "").trim().toLowerCase();
    if (!username) throw new HttpError(400, "MISSING_TARGET", "Provide uid or username");
    const resolved = (await rtdb().ref(`usernames/${username}`).once("value")).val();
    if (typeof resolved !== "string" || !resolved) {
      throw new HttpError(404, "USER_NOT_FOUND", `No user with username "${username}"`);
    }
    targetUid = resolved;
  }

  // Phase 34: the OWNER can top up their own INSP freely ("tashla olsin") —
  // higher cap and negative amounts allowed (floor at zero in the tx below).
  // Everyone else keeps the add-only caps.
  const self = targetUid === admin.uid;
  if (!self && coins < 0) throw new HttpError(400, "INVALID_AMOUNT", "Coins must be positive for other users");
  if (coins > (self ? 2_000_000 : 100000)) {
    throw new HttpError(400, "AMOUNT_TOO_LARGE", self ? "Self-gift cap is 2,000,000" : "Gift exceeds limits (coins<=100000)");
  }
  if (cases > 1000 || goldCases > 1000 || tradingCases > 1000) {
    throw new HttpError(400, "AMOUNT_TOO_LARGE", "Gift exceeds limits (cases<=1000, goldCases<=1000, tradingCases<=1000)");
  }

  if (prop) {
    const size = Math.round(Number(prop.size) || 0);
    if (size < 5_000 || size > 1_000_000) {
      throw new HttpError(400, "PROP_SIZE_INVALID", "Prop account size must be between $5,000 and $1,000,000");
    }
    const kind = ["1step", "2step", "instant"].includes(prop.kind) ? (prop.kind as "1step" | "2step" | "instant") : null;
    // P253 (owner) — optional rules: explicit overrides win; otherwise the
    // gifted account carries the platform's standard challenge ruleset
    // (defaultChallenge) so it is born a CHALLENGE, never a bare DEMO.
    const settings = await getPlatformSettings();
    const dc = settings.defaultChallenge;
    const explicit = prop.rules && typeof prop.rules === "object" ? (prop.rules as Record<string, unknown>) : null;
    const rules = explicit ?? {
      profitTargetPct: dc.profitTargetPct,
      dailyLossLimitPct: dc.dailyLossLimitPct,
      maxDrawdownPct: dc.maxDrawdownPct,
      minTradingDays: dc.minTradingDays,
      maxTradingDays: dc.maxTradingDays,
      maxOpenPositions: dc.maxOpenPositions,
    };
    const acc = await createAccount(targetUid, String(prop.label || `Gifted $${size.toLocaleString("en-US")}`).slice(0, 32), size, {
      rules: rules as any,
      kind,
      challengeTypeId: typeof prop.challengeTypeId === "string" && prop.challengeTypeId.trim() ? prop.challengeTypeId.trim() : null,
      challengeName: String(prop.challengeName || `Gifted $${size.toLocaleString("en-US")} challenge`).slice(0, 60),
      burnAfterPayout: prop.burnAfterPayout === true,
      profitSplitPct: Number(prop.profitSplitPct) || null,
    });
    await logLedger({
      type: "admin_gift_prop",
      target: targetUid,
      accountId: acc.id,
      size,
      kind,
      note,
      by: admin.email || admin.uid,
    });
    void pushNotif(rtdb(), targetUid, `gift_prop_${acc.id}`, {
      category: "rewards",
      priority: "important",
      title: `Prop account gifted — $${size.toLocaleString("en-US")}`,
      body: `${kind ? `${kind.toUpperCase()} challenge` : "Custom challenge"} · activate it on the Prop Firm page.`,
      url: "/prop-firm",
      at: Date.now(),
    });
    return res.status(200).json({ ok: true, targetUid, prop: { accountId: acc.id, size, kind } });
  }

  const tx = await rtdb()
    .ref(`economy/${targetUid}`)
    .transaction((current: any) => {
      const eco = current || { coins: 0, cases: 0, streak: 0, totalClaimed: 0 };
      return {
        ...eco,
        coins: Math.max(0, (eco.coins || 0) + coins), // never negative
        cases: (eco.cases || 0) + cases,
        goldCases: (eco.goldCases || 0) + goldCases,
        tradingCases: (eco.tradingCases || 0) + tradingCases,
        updatedAt: Date.now(),
      };
    });
  if (!tx.committed) throw new HttpError(500, "TX_FAILED", "Could not update economy");

  await logLedger({
    type: "admin_gift",
    target: targetUid,
    coins,
    cases,
    goldCases,
    tradingCases,
    note,
    by: admin.email || admin.uid,
  });
  // P245 — the credited reward is announced (idempotency rides the ledger
  // moment; a retried gift is a distinct event by design).
  await pushNotif(rtdb(), targetUid, `admin_gift_${Date.now()}`, {
    category: "rewards",
    priority: "important",
    title: "Reward credited to your account",
    body: [
      coins ? `+${coins.toLocaleString("en-US")} INSP` : "",
      cases ? `${cases} Inspire Case${cases === 1 ? "" : "s"}` : "",
      goldCases ? `${goldCases} Gold Case${goldCases === 1 ? "" : "s"}` : "",
      tradingCases ? `${tradingCases} Trading Case${tradingCases === 1 ? "" : "s"}` : "",
    ].filter(Boolean).join(" · ") + (note ? ` — ${note}` : ""),
    url: "/inventory",
    at: Date.now(),
  }).catch(() => {});

  res.status(200).json({ ok: true, targetUid, coins: tx.snapshot.val().coins, cases: tx.snapshot.val().cases });
});

function safeParse(raw: string): any {
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}
