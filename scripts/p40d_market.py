#!/usr/bin/env python3
"""P40-D — market quantity: the seller chooses HOW MANY units to list
(per-unit price, 1..99); the buyer can buy a partial quantity; the listing
stays active with the remaining count; cancel refunds everything left."""

def patch(path, pairs, label=""):
    s = open(path).read()
    for old, new in pairs:
        if old not in s:
            print(f"FAIL[{path}]: anchor missing:\n{old[:220]}")
            raise SystemExit(1)
        s = s.replace(old, new, 1)
    open(path, "w").write(s)
    print(f"OK {path} {label}")

# ---------------- server: list.ts ----------------
patch("api/_src/market/list.ts", [
    ('import { handle, requireUser, assertPost, rtdb, HttpError, logLedger, decrementCounter } from "../lib/firebase";',
     'import { handle, requireUser, assertPost, rtdb, HttpError, logLedger, decrementAmount } from "../lib/firebase";'),
    ("""  const kind = body.kind === "case" ? "case" : "fragment";""",
     """  const kind = body.kind === "case" ? "case" : "fragment";

  // P40 — how many units the seller is listing (per-unit price, 1..99)
  const reqQty = Math.floor(Number(body.quantity) || 1);
  const quantity = Math.min(Math.max(reqQty, 1), 99);"""),
    ("  await decrementCounter(escrowRef, insufficientError);",
     "  await decrementAmount(escrowRef, quantity, insufficientError);"),
    ("    await escrowRef.transaction((c: any) => (c || 0) + 1);",
     "    await escrowRef.transaction((c: any) => (c || 0) + quantity);"),
    ("""    price: normalizedPrice,
    status: "active",""",
     """    price: normalizedPrice,
    quantity,
    status: "active","""),
], "list")

# ---------------- server: buy.ts (partial purchases) ----------------
patch("api/_src/market/buy.ts", [
    ("""  const listingRef = db.ref(`market/${listingId}`);
  const tx = await listingRef.transaction((current: any) => {
    if (current && current.status === "active" && current.sellerUid !== user.uid) {
      return { ...current, status: "sold", buyerUid: user.uid, soldAt: now };
    }
    return current; // no-op: missing / sold / own listing
  });
  const reserved = tx.snapshot.val();
  if (!tx.committed || !reserved || reserved.status !== "sold" || reserved.buyerUid !== user.uid) {
    if (reserved && reserved.sellerUid === user.uid) {
      throw new HttpError(400, "OWN_LISTING", "You can't buy your own listing");
    }
    throw new HttpError(400, "NOT_AVAILABLE", "Listing is no longer available");
  }
  const listing = reserved;""",
     """  const listingRef = db.ref(`market/${listingId}`);
  // P40 — optional partial purchase: quantity (1..remaining). Taking fewer
  // than all units keeps the listing ACTIVE with the remaining count; the
  // bought units are held by pendingUid/pendingQty until payment settles.
  const wantQty = Math.max(1, Math.min(Math.floor(Number((req.body as any)?.quantity) || 1), 99));
  let taken = 1;
  const tx = await listingRef.transaction((current: any) => {
    if (!current || current.status !== "active" || current.sellerUid === user.uid) {
      return current; // no-op: missing / sold / own listing
    }
    const avail = Math.max(1, Math.floor(Number(current.quantity) || 1));
    taken = Math.min(wantQty, avail);
    const remaining = avail - taken;
    if (remaining <= 0) {
      return { ...current, status: "sold", quantity: 0, buyerUid: user.uid, soldAt: now };
    }
    return { ...current, quantity: remaining, pendingUid: user.uid, pendingQty: taken };
  });
  const reserved = tx.snapshot.val();
  if (!tx.committed || !reserved || reserved.sellerUid === user.uid) {
    if (reserved && reserved.sellerUid === user.uid) {
      throw new HttpError(400, "OWN_LISTING", "You can't buy your own listing");
    }
    throw new HttpError(400, "NOT_AVAILABLE", "Listing is no longer available");
  }
  const justSold = reserved.status === "sold" && reserved.buyerUid === user.uid;
  const pending = reserved.status === "active" && reserved.pendingUid === user.uid;
  if (!justSold && !pending) {
    throw new HttpError(400, "NOT_AVAILABLE", "Listing is no longer available");
  }
  const listing = reserved;
  const qty = taken;"""),
    ("""  const revertListing = async () => {
    await db.ref(`market/${listingId}`).transaction((current: any) => {
      if (current && current.status === "sold" && current.buyerUid === user.uid) {
        return { ...current, status: "active", buyerUid: null, soldAt: null };
      }
      return current; // someone else changed it, leave as-is
    });
  };""",
     """  const revertListing = async () => {
    await db.ref(`market/${listingId}`).transaction((current: any) => {
      if (!current) return current;
      // a full purchase was reserved — restore it with its units
      if (current.status === "sold" && current.buyerUid === user.uid) {
        return { ...current, status: "active", buyerUid: null, soldAt: null, quantity: Math.max(1, Math.floor(Number(current.quantity) || 0) + qty) };
      }
      // a partial hold was reserved — give the units back to the pool
      if (current.pendingUid === user.uid) {
        return {
          ...current,
          quantity: Math.max(1, Math.floor(Number(current.quantity) || 0) + (current.pendingQty || qty)),
          pendingUid: null,
          pendingQty: null,
        };
      }
      return current; // someone else changed it, leave as-is
    });
  };"""),
    ("""  const payTx = await coinsRef.transaction((c: any) => {
    const v = c || 0;
    return v >= listing.price ? v - listing.price : v; // never undefined
  });""",
     """  const totalDue = Math.round(listing.price * qty * 100) / 100;
  const payTx = await coinsRef.transaction((c: any) => {
    const v = c || 0;
    return v >= totalDue ? v - totalDue : v; // never undefined
  });"""),
    ("  const priceCents = Math.round(listing.price * 100);",
     "  const priceCents = Math.round(totalDue * 100);"),
    ("      await db.ref(`economy/${user.uid}/coins`).transaction((c: any) => (c || 0) + listing.price);",
     "      await db.ref(`economy/${user.uid}/coins`).transaction((c: any) => (c || 0) + totalDue);"),
    ("    await deliverRef.transaction((c: any) => (c || 0) + 1);",
     "    await deliverRef.transaction((c: any) => (c || 0) + qty);"),
    ("""    await db
      .ref(`inventory/${user.uid}/${listing.fragmentId}/count`)
      .transaction((c: any) => (c || 0) + 1);""",
     """    await db
      .ref(`inventory/${user.uid}/${listing.fragmentId}/count`)
      .transaction((c: any) => (c || 0) + qty);"""),
    ("""  await logLedger({
    type: "market_buy",""",
     """  // P40 — release the partial-purchase hold on the remaining units
  if (pending) {
    await db.ref(`market/${listingId}`).transaction((current: any) => {
      if (current && current.pendingUid === user.uid) {
        return { ...current, pendingUid: null, pendingQty: null };
      }
      return current;
    });
  }

  await logLedger({
    type: "market_buy","""),
    ("""    price: listing.price,
    fee,
    sellerReceives,
  });

  res.status(200).json({
    ok: true,
    listing: reserved,
    coinsLeft: coinsAfter,
  });""",
     """    price: totalDue,
    quantity: qty,
    fee,
    sellerReceives,
  });

  res.status(200).json({
    ok: true,
    listing: reserved,
    quantityBought: qty,
    coinsLeft: coinsAfter,
  });"""),
], "buy")

# ---------------- server: cancel.ts (refund everything left) ----------------
patch("api/_src/market/cancel.ts", [
    ("""    await refundRef.transaction((c: any) => (c || 0) + 1);""",
     """    await refundRef.transaction((c: any) => (c || 0) + (listing.quantity || 1));"""),
    ("""    await db
      .ref(`inventory/${user.uid}/${listing.fragmentId}/count`)
      .transaction((c: any) => (c || 0) + 1);""",
     """    await db
      .ref(`inventory/${user.uid}/${listing.fragmentId}/count`)
      .transaction((c: any) => (c || 0) + (listing.quantity || 1));"""),
], "cancel")

# ---------------- client: use-market.ts ----------------
patch("client/src/hooks/use-market.ts", [(
    """  price: number;
  status: "active" | "sold" | "canceled";""",
     """  price: number;
  /** P40 — units remaining at that per-unit price (1 for old listings) */
  quantity?: number;
  status: "active" | "sold" | "canceled";"""),
], "use-market")
