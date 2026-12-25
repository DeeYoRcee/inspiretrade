/**
 * POST /api/market?action=list   { fragmentId, price }  — list a fragment
 *                            OR  { kind: "case", caseId, price } — list a case
 * Creates a market listing. The item is escrowed: it leaves the seller's
 * inventory (or case counters) immediately and is only returned on cancel.
 */
import { handle, requireUser, assertPost, rtdb, HttpError, logLedger, decrementAmount } from "../lib/firebase";
import { getFragment, CASES, MAX_ACTIVE_LISTINGS, MIN_LISTING_PRICE, MAX_LISTING_PRICE } from "../lib/fragments";
import { getAdminRole } from "../lib/platform";
import { levelForXp } from "../../../shared/xp";
import { SELL_UNLOCK_LEVEL } from "../../../shared/market-gate";

const CASE_ID_RE = /^[a-z0-9][a-z0-9-]{2,23}$/;

export default handle(async (req, res) => {
  assertPost(req);
  const user = await requireUser(req);
  // P80 §5 — server-authoritative level gate (a tampered client cannot
  // bypass it by calling the API directly). Admins keep their tools.
  const admin = await getAdminRole(user).catch(() => null);
  if (!admin) {
    const xp = Number((await rtdb().ref(`economy/${user.uid}/xp`).get()).val()) || 0;
    const level = levelForXp(xp);
    if (level < SELL_UNLOCK_LEVEL) {
      throw new HttpError(403, "SELL_LOCKED", `Selling unlocks at Level ${SELL_UNLOCK_LEVEL} — you are Level ${level}. Earn XP by trading to unlock the seller tools.`);
    }
  }
  const { fragmentId, caseId, price } = req.body || {};
  const body = (req.body && typeof req.body === "object") ? req.body : {};
  const kind = body.kind === "case" ? "case" : "fragment";

  // P40 — how many units the seller is listing (per-unit price, 1..99)
  const reqQty = Math.floor(Number(body.quantity) || 1);
  const quantity = Math.min(Math.max(reqQty, 1), 99);

  // Resolve WHAT is being sold → the escrow counter ref + a friendly name.
  let escrowRef: any;
  let itemName: string;
  let insufficientError: HttpError;
  let listingItem: Record<string, unknown>;

  if (kind === "case") {
    const id = String(caseId || "");
    // P203 (owner) — the built-in cases can no longer be LISTED (and buying
    // them is refused in buy.ts): only custom cases stay tradeable
    if (id === "inspire" || id === "gold" || id === "trading") {
      throw new HttpError(403, "CASE_NOT_TRADEABLE", "Built-in cases are no longer sold on the marketplace");
    }
    if (id === "inspire" || id === "gold" || id === "trading") {
      escrowRef = id === "gold"
        ? rtdb().ref(`economy/${user.uid}/goldCases`)
        : id === "trading"
          ? rtdb().ref(`economy/${user.uid}/tradingCases`)
          : rtdb().ref(`economy/${user.uid}/cases`);
      itemName = CASES[id].name;
      insufficientError = new HttpError(400, "NO_CASES", "You don't own this case");
      listingItem = { kind: "case", caseId: id };
    } else {
      if (!CASE_ID_RE.test(id)) throw new HttpError(400, "BAD_CASE", "Unknown case");
      const def = (await rtdb().ref(`economyConfig/cases/${id}`).get()).val();
      if (!def) throw new HttpError(400, "BAD_CASE", "Unknown case");
      escrowRef = rtdb().ref(`economy/${user.uid}/customCases/${id}`);
      itemName = String(def.name || id);
      insufficientError = new HttpError(400, "NO_CASES", "You don't own this case");
      listingItem = { kind: "case", caseId: id };
    }
  } else {
    const fragment = getFragment(String(fragmentId || ""));
    if (!fragment) throw new HttpError(400, "BAD_FRAGMENT", "Unknown fragment");
    escrowRef = rtdb().ref(`inventory/${user.uid}/${fragment.id}/count`);
    itemName = fragment.name;
    insufficientError = new HttpError(400, "NO_FRAGMENT", "You don't own this fragment");
    listingItem = { kind: "fragment", fragmentId: fragment.id };
  }

  // Prices are decimal INSP with 2-digit precision (e.g. 0.03). Normalize to
  // cents and reject anything that isn't an exact 2-decimal value.
  const rawPrice = Number(price);
  const priceCents = Math.round(rawPrice * 100);
  const normalizedPrice = priceCents / 100;
  if (
    !Number.isFinite(rawPrice) ||
    Math.abs(rawPrice - normalizedPrice) > 1e-9 ||
    normalizedPrice < MIN_LISTING_PRICE ||
    normalizedPrice > MAX_LISTING_PRICE
  ) {
    throw new HttpError(400, "BAD_PRICE", `Price must be between $${MIN_LISTING_PRICE} and $${MAX_LISTING_PRICE} (USD, up to 2 decimals)`);
  }

  const db = rtdb();
  const now = Date.now();

  // Escrow: atomically take the item out of the seller's inventory / cases.
  // (See decrementCounter — the update fn must never return undefined.)
  await decrementAmount(escrowRef, quantity, insufficientError);
  // P242 (owner: "caselar yo'qolib qoldi" — cases vanished) — REFUND-SAFE ESCROW:
  // everything after the decrement is wrapped so a failed read/write (RTDB
  // quota, network) can never strand the escrowed item: the item goes BACK
  // and the refund is ledgered before the real error surfaces.
  let escrowRefunded = false;
  try {

    // Cap the number of active listings per user (refund escrow if exceeded).
    // P39 — owner/admin accounts are EXEMPT: the CEO must be able to list as
    // many cases as they want (user request). Regular users keep the cap.
    const adminRole = await getAdminRole(user).catch(() => null);
    const allListings = (await db.ref("market").get()).val() || {};
    const activeMine = Object.values<any>(allListings).filter(
      (l) => l && l.sellerUid === user.uid && l.status === "active",
    ).length;
    if (!adminRole && activeMine >= MAX_ACTIVE_LISTINGS) {
      escrowRefunded = true;
      await escrowRef.transaction((c: any) => (c || 0) + quantity);
      throw new HttpError(400, "TOO_MANY_LISTINGS", `You can have at most ${MAX_ACTIVE_LISTINGS} active listings`);
    }

    let sellerName = "Trader";
    try {
      const snap = await db.ref(`users/${user.uid}/profile/username`).get();
      if (snap.exists() && typeof snap.val() === "string") sellerName = snap.val();
    } catch {
      // fall back to generic name
    }

    const listingRef = db.ref("market").push();
    const listing: Record<string, any> = {
      id: listingRef.key,
      sellerUid: user.uid,
      sellerName,
      itemName,
      ...listingItem,
      price: normalizedPrice,
      quantity,
      status: "active",
      listedAt: now,
    };
    await listingRef.set(listing);

    await logLedger({ type: "market_list", uid: user.uid, listingId: listingRef.key, kind, caseId: listing.caseId, fragmentId: listing.fragmentId, price: normalizedPrice });

    res.status(200).json({ ok: true, listing });
  } catch (e) {
    if (!escrowRefunded) {
      // give the item back, ledger the refund, then surface the real error
      await escrowRef.transaction((c: any) => (c || 0) + quantity).catch(() => {});
      await logLedger({
        type: "market_list_escrow_refund",
        uid: user.uid, kind, caseId, fragmentId, quantity,
        reason: String((e as any)?.code || (e as any)?.message || e).slice(0, 120),
        at: now,
      }).catch(() => {});
    }
    throw e;
  }
});
