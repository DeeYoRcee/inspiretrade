#!/usr/bin/env python3
"""P40-F — MarketPage UI for quantity: seller picks how many units to list;
buyer can pick a partial quantity; listing cards show ×N."""

def patch(path, pairs, label=""):
    s = open(path).read()
    for old, new, cnt in pairs:
        n = s.count(old)
        if n < cnt:
            print(f"FAIL[{path}]: anchor missing (found {n}, need {cnt}):\n{old[:220]}")
            raise SystemExit(1)
        s = s.replace(old, new)
    open(path, "w").write(s)
    print(f"OK {path} {label}")

P = "client/src/pages/MarketPage.tsx"
patch(P, [
    # 1) state
    ("""  const [sellItem, setSellItem] = useState<string>("");
  const [sellPrice, setSellPrice] = useState<string>("");""",
     """  const [sellItem, setSellItem] = useState<string>("");
  const [sellPrice, setSellPrice] = useState<string>("");
  // P40 — how many units the seller lists (per-unit price)
  const [sellQty, setSellQty] = useState<string>("");""", 1),
    # 2) qty validity + receive preview scales with quantity
    ("""  const receive = priceValid ? sellerReceives(parsedPrice) : 0;""",
     """  // P40 — quantity clamp + the receive preview covers ALL listed units
  const maxSellQty = sellItem.startsWith("c:")
    ? ownedCases.find((c) => `c:${c.caseId}` === sellItem)?.count ?? 1
    : inventory?.[sellItem.slice(2)] ?? 1;
  const sellQtyNum = Math.max(1, Math.min(Math.floor(Number(sellQty) || 1), Math.max(1, maxSellQty), 99));
  const receive = priceValid ? Math.round(sellerReceives(parsedPrice) * sellQtyNum * 100) / 100 : 0;""", 1),
    # 3) mutation bodies carry quantity
    ("""      if (sellItem.startsWith("c:")) {
        return authedFetch("/api/market?action=list", { kind: "case", caseId: sellItem.slice(2), price });
      }
      return authedFetch("/api/market?action=list", { fragmentId: sellItem.slice(2), price });""",
     """      if (sellItem.startsWith("c:")) {
        return authedFetch("/api/market?action=list", { kind: "case", caseId: sellItem.slice(2), price, quantity: sellQtyNum });
      }
      return authedFetch("/api/market?action=list", { fragmentId: sellItem.slice(2), price, quantity: sellQtyNum });""", 1),
    # 4) buy mutation accepts { listingId, quantity } (strings stay supported)
    ("""    mutationFn: async (listingId: string) => authedFetch("/api/market?action=buy", { listingId }),""",
     """    mutationFn: async (arg: string | { listingId: string; quantity?: number }) =>
      authedFetch("/api/market?action=buy",
        typeof arg === "string" ? { listingId: arg } : { listingId: arg.listingId, quantity: arg.quantity }),""", 1),
    # 5) sell form: 3 columns + quantity field after price
    ("""                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-muted-foreground">{t("priceLabel")}</label>
                      <Input
                        type="number"
                        min={MIN_LISTING_PRICE}
                        max={MAX_LISTING_PRICE}
                        step={0.01}
                        value={sellPrice}
                        onChange={(e) => setSellPrice(e.target.value)}
                        placeholder="0.03"
                        className="rounded-xl"
                      />
                    </div>
                  </div>""",
     """                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-muted-foreground">{t("priceLabel")}</label>
                      <Input
                        type="number"
                        min={MIN_LISTING_PRICE}
                        max={MAX_LISTING_PRICE}
                        step={0.01}
                        value={sellPrice}
                        onChange={(e) => setSellPrice(e.target.value)}
                        placeholder="0.03"
                        className="rounded-xl"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-muted-foreground">Quantity ×</label>
                      <Input
                        type="number"
                        min={1}
                        max={Math.max(1, maxSellQty)}
                        step={1}
                        value={sellQty}
                        onChange={(e) => setSellQty(e.target.value)}
                        placeholder={`1–${Math.max(1, maxSellQty)}`}
                        className="rounded-xl"
                      />
                    </div>
                  </div>""", 1),
    # 6) listing cards: show the remaining unit count next to the price
    ("""<span className="font-number font-bold text-amber-400">{listing.price} INSP</span>""",
     """<span className="font-number font-bold text-amber-400">{listing.price}{listing.quantity && listing.quantity > 1 ? ` ×${listing.quantity}` : ""} INSP</span>""", 2),
    # 7) ListingAction: buyer quantity picker for multi-unit listings
    ("""function ListingAction({ listing, coins, buyMutation, t }: {
  listing: MarketListing;
  coins: number;
  buyMutation: any;
  t: (key: string) => string;
}) {
  const isOwn = listing.isOwn === true;
  const insufficient = coins < listing.price;
  if (isOwn) {
    return (
      <Button variant="secondary" size="sm" className="w-full rounded-xl" disabled>
        {t("ownListing")}
      </Button>
    );
  }
  return (
    <Button
      size="sm"
      className="w-full rounded-xl font-semibold"
      disabled={insufficient || buyMutation.isPending}
      onClick={() => buyMutation.mutate(listing.id)}
    >
      {insufficient ? t("insufficientCoins") : <><Coins className="mr-1.5 h-4 w-4" />{t("buyButton")}</>}
    </Button>
  );
}""",
     """function ListingAction({ listing, coins, buyMutation, t }: {
  listing: MarketListing;
  coins: number;
  buyMutation: any;
  t: (key: string) => string;
}) {
  const isOwn = listing.isOwn === true;
  // P40 — multi-unit listings: the buyer picks how many units to take
  const avail = Math.max(1, Math.floor(Number(listing.quantity) || 1));
  const [qty, setQty] = useState(1);
  const total = Math.round(listing.price * qty * 100) / 100;
  const insufficient = coins < total;
  if (isOwn) {
    return (
      <Button variant="secondary" size="sm" className="w-full rounded-xl" disabled>
        {t("ownListing")}
      </Button>
    );
  }
  return (
    <div className="space-y-1.5">
      {avail > 1 && (
        <div className="flex items-center gap-2">
          <Input
            type="number"
            min={1}
            max={avail}
            step={1}
            value={qty}
            onChange={(e) => setQty(Math.max(1, Math.min(Math.floor(Number(e.target.value) || 1), avail)))}
            className="h-8 w-20 rounded-lg text-xs"
            aria-label="quantity"
          />
          <span className="text-[11px] text-muted-foreground">× {listing.price} INSP = <b className="text-amber-400">{total}</b></span>
        </div>
      )}
      <Button
        size="sm"
        className="w-full rounded-xl font-semibold"
        disabled={insufficient || buyMutation.isPending}
        onClick={() => buyMutation.mutate({ listingId: listing.id, quantity: qty })}
      >
        {insufficient ? t("insufficientCoins") : <><Coins className="mr-1.5 h-4 w-4" />{t("buyButton")}{avail > 1 ? ` (${qty})` : ""}</>}
      </Button>
    </div>
  );
}""", 1),
], "market-ui")
