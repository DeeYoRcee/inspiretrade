import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { motion } from "framer-motion";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AtSign, Briefcase, DollarSign, Crown, Store, Tag, XCircle, ShoppingBag, Info, Gem, Box } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

/** P203 (owner) — the three BUILT-IN cases (Inspire / Gold / Trading) are no
    longer tradeable on the marketplace: they can't be listed or bought. */
const BUILTIN_CASE_IDS = new Set(["inspire", "gold", "trading"]);
import { useToast } from "@/hooks/use-toast";
import { useLanguage } from "@/lib/language-context";
import { authedFetch } from "@/lib/api";
import { useEconomy, useInventory, useEconomyInvalidator, useCustomCases, type CustomCaseDef } from "@/hooks/use-economy";
import { useMarketListings, type MarketListing } from "@/hooks/use-market";
import { useIsAdmin } from "@/hooks/use-admin";
import { FragmentCard } from "@/components/rewards/FragmentCard";
import { ALL_FRAGMENTS, getFragment, CASES, MARKET_FEE_PERCENT, MIN_LISTING_PRICE, MAX_LISTING_PRICE, sellerReceives, type FragmentDef } from "@shared/fragments";
import { cn } from "@/lib/utils";
import { formatUsdAmount } from "@shared/wallet";
import { levelForXp } from "@shared/xp";
import { SELL_UNLOCK_LEVEL } from "@shared/market-gate";

export default function MarketPage() {
  /* P259 — turbulence/displacement filter for the water droplet (the droplet
     layer only; tab text never passes through it, so text stays sharp). */
  const waterFilter = (
    <svg aria-hidden width="0" height="0" style={{ position: "absolute" }}>
      <filter id="water-wobble" x="-20%" y="-20%" width="140%" height="140%">
        <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="1" result="n">
          <animate attributeName="baseFrequency" values="0.9;1.05;0.9" dur="6s" repeatCount="indefinite" />
        </feTurbulence>
        <feDisplacementMap in="SourceGraphic" in2="n" scale="5" />
      </filter>
    </svg>
  );

  /* P259 — droplet position + ripple for the water tab switcher */
  const [tab, setTab] = useState("market");
  const tabRefs = useRef<Record<string, HTMLElement | null>>({ market: null, usernames: null, mine: null });
  const [drop, setDrop] = useState({ x: 0, w: 0 });
  const [ripple, setRipple] = useState<{ x: number; id: number } | null>(null);
  useEffect(() => {
    const el = tabRefs.current[tab];
    if (el) setDrop({ x: el.offsetLeft, w: el.offsetWidth });
  }, [tab]);
  const { t } = useLanguage();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { data: economy } = useEconomy();
  const { data: inventory } = useInventory();
  const { data: listings } = useMarketListings();
  const isAdmin = useIsAdmin();
  const invalidate = useEconomyInvalidator();

  const coins = economy?.coins ?? 0;
  const { data: customCases } = useCustomCases();
  // "f:<fragmentId>" or "c:<caseId>" — one selector sells fragments AND cases
  const [sellItem, setSellItem] = useState<string>("");
  const [sellPrice, setSellPrice] = useState<string>("");
  // P40 — how many units the seller lists (per-unit price)
  const [sellQty, setSellQty] = useState<string>("");
  // username market — owner-only sale form
  const [uName, setUName] = useState("");
  const [uPrice, setUPrice] = useState("");

  const ownedSellable = useMemo(
    () => ALL_FRAGMENTS.filter((f) => (inventory?.[f.id] || 0) >= 1),
    [inventory],
  );

  // P80 §5 — the trader level drives the seller gate (server re-validates;
  // a tampered client just sees the same refusal from the API). xp rides the
  // economy row but is not typed on the client Economy interface.
  const sellLevel = levelForXp(Number((economy as any)?.xp) || 0);
  const sellLocked = sellLevel < SELL_UNLOCK_LEVEL;

  // owned cases of every kind: the two built-ins + the owner's custom cases
  const ownedCases: { caseId: string; name: string; count: number; isGold: boolean; def?: CustomCaseDef }[] = useMemo(() => {
    const list: { caseId: string; name: string; count: number; isGold: boolean; def?: CustomCaseDef }[] = [];
    if ((economy?.cases ?? 0) > 0) list.push({ caseId: "inspire", name: CASES.inspire.name, count: economy!.cases, isGold: false });
    if ((economy?.goldCases ?? 0) > 0) list.push({ caseId: "gold", name: CASES.gold.name, count: economy!.goldCases, isGold: true });
    if ((economy?.tradingCases ?? 0) > 0) list.push({ caseId: "trading", name: CASES.trading.name, count: economy!.tradingCases ?? 0, isGold: false });
    for (const def of customCases ?? []) {
      const count = economy?.customCases?.[def.caseId] ?? 0;
      if (count > 0) list.push({ caseId: def.caseId, name: def.name, count, isGold: false, def });
    }
    return list;
  }, [economy, customCases]);

  const listMutation = useMutation({
    mutationFn: async () => {
      const price = Number(sellPrice);
      if (sellItem.startsWith("c:")) {
        return authedFetch("/api/market?action=list", { kind: "case", caseId: sellItem.slice(2), price, quantity: sellQtyNum });
      }
      return authedFetch("/api/market?action=list", { fragmentId: sellItem.slice(2), price, quantity: sellQtyNum });
    },
    onSuccess: () => {
      toast({ title: t("listingCreated") });
      setSellItem("");
      setSellPrice("");
      invalidate();
    },
    onError: (error: any) => {
      toast({ title: t("serverError"), description: String(error?.message || ""), variant: "destructive" });
    },
  });

  const cancelMutation = useMutation({
    mutationFn: async (listingId: string) => authedFetch("/api/market?action=cancel", { listingId }),
    onSuccess: () => {
      toast({ title: t("listingCanceled") });
      invalidate();
    },
    onError: (error: any) => {
      toast({ title: t("serverError"), description: String(error?.message || ""), variant: "destructive" });
    },
  });

  const buyMutation = useMutation({
    mutationFn: async (arg: string | { listingId: string; quantity?: number }) =>
      authedFetch("/api/market?action=buy",
        typeof arg === "string" ? { listingId: arg } : { listingId: arg.listingId, quantity: arg.quantity }),
    onSuccess: (result: any) => {
      toast({ title: t("purchaseSuccess") });
      invalidate();
      // a username purchase changes the buyer's identity — refresh everything
      if (result?.username) {
        queryClient.invalidateQueries({ queryKey: ["userProfile"] });
        queryClient.invalidateQueries({ queryKey: ["publicProfileSettings"] });
        queryClient.invalidateQueries({ queryKey: ["publicProfile"] });
      }
    },
    onError: (error: any) => {
      toast({ title: t("serverError"), description: String(error?.message || ""), variant: "destructive" });
    },
  });

  // owner-only: put a handle up for sale / pull it back
  const uListMutation = useMutation({
    mutationFn: async () => {
      const price = Number(uPrice);
      return authedFetch("/api/admin?action=usernameList", { username: uName.trim(), price });
    },
    onSuccess: () => {
      toast({ title: t("usernameListedOk") });
      setUName("");
      setUPrice("");
      queryClient.invalidateQueries({ queryKey: ["market"] });
    },
    onError: (error: any) => {
      toast({ title: t("serverError"), description: String(error?.message || ""), variant: "destructive" });
    },
  });

  const uUnlistMutation = useMutation({
    mutationFn: async (listingId: string) => authedFetch("/api/admin?action=usernameUnlist", { listingId }),
    onSuccess: () => {
      toast({ title: t("usernameUnlistedOk") });
      queryClient.invalidateQueries({ queryKey: ["market"] });
    },
    onError: (error: any) => {
      toast({ title: t("serverError"), description: String(error?.message || ""), variant: "destructive" });
    },
  });

  const usernameListings = (listings || []).filter((l) => l.kind === "username");
  const uPriceValid = Number(uPrice) >= MIN_LISTING_PRICE && Number(uPrice) <= MAX_LISTING_PRICE;

  const myListings = (listings || []).filter((listing) => listing.isOwn && listing.kind !== "username");

  // Prices are USD amounts with up to 2 decimals (e.g. 0.03).
  const rawPrice = Number(sellPrice);
  const parsedPrice = Math.round(rawPrice * 100) / 100;
  const priceValid =
    sellPrice.trim() !== "" &&
    Number.isFinite(rawPrice) &&
    Math.abs(rawPrice - parsedPrice) < 1e-9 &&
    parsedPrice >= MIN_LISTING_PRICE &&
    parsedPrice <= MAX_LISTING_PRICE;
  // P40 — quantity clamp + the receive preview covers ALL listed units
  const maxSellQty = sellItem.startsWith("c:")
    ? ownedCases.find((c) => `c:${c.caseId}` === sellItem)?.count ?? 1
    : inventory?.[sellItem.slice(2)] ?? 1;
  const sellQtyNum = Math.max(1, Math.min(Math.floor(Number(sellQty) || 1), Math.max(1, maxSellQty), 99));
  const receive = priceValid ? Math.round(sellerReceives(parsedPrice) * sellQtyNum * 100) / 100 : 0;

  return (
    <div className="container mx-auto max-w-5xl space-y-6 p-4 sm:px-6">
      {waterFilter}
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{t("market")}</h1>
          <p className="text-sm text-muted-foreground">{t("marketSubtitle")}</p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="outline" className="gap-1.5 rounded-full border-border/60 bg-card/60 px-3 py-1.5 text-sm font-bold text-primary">
            {formatUsdAmount(coins)}
          </Badge>
          <span className="text-xs text-muted-foreground">USD account balance</span>
        </div>
      </div>

        <Tabs value={tab} onValueChange={setTab}>
  {/* P259 — water droplet tab switcher: a clear droplet flows to the active
      tab (springy, transform-only), idle micro-wobble via SVG turbulence on
      the droplet layer only — text stays sharp. Reduced motion: no wobble/flow. */}
  <TabsList className="market-water relative grid w-full grid-cols-3 rounded-full border border-white/25 sm:inline-flex sm:w-auto">
    <span aria-hidden className="market-droplet" style={{ transform: `translateX(${drop.x}px)`, width: drop.w }} />
    {ripple && <span key={ripple.id} aria-hidden className="market-ripple" style={{ left: ripple.x }} onAnimationEnd={() => setRipple(null)} />}
    <TabsTrigger ref={(el) => { tabRefs.current.market = el as HTMLButtonElement | null; }} onClick={(e) => { const r = (e.currentTarget as HTMLElement).parentElement?.getBoundingClientRect(); if (r) setRipple({ x: e.clientX - r.left, id: Date.now() }); }} value="market" className="gap-1.5 rounded-full"><Store className="h-4 w-4" />{t("marketTab")}</TabsTrigger>
    <TabsTrigger ref={(el) => { tabRefs.current.usernames = el as HTMLButtonElement | null; }} onClick={(e) => { const r = (e.currentTarget as HTMLElement).parentElement?.getBoundingClientRect(); if (r) setRipple({ x: e.clientX - r.left, id: Date.now() }); }} value="usernames" className="gap-1.5 rounded-full"><AtSign className="h-4 w-4" />{t("usernamesTab")}</TabsTrigger>
    <TabsTrigger ref={(el) => { tabRefs.current.mine = el as HTMLButtonElement | null; }} onClick={(e) => { const r = (e.currentTarget as HTMLElement).parentElement?.getBoundingClientRect(); if (r) setRipple({ x: e.clientX - r.left, id: Date.now() }); }} value="mine" className="gap-1.5 rounded-full"><ShoppingBag className="h-4 w-4" />{t("myListings")}</TabsTrigger>
  </TabsList>

        {/* Marketplace */}
        <TabsContent value="market" className="mt-4">
          {!listings?.filter((l) => l.kind !== "username").length ? (
            <Card className="glass-panel border-border/50">
              <CardContent className="flex flex-col items-center gap-2 py-12 text-center">
                <Store className="h-10 w-10 text-muted-foreground/50" />
                <p className="text-sm text-muted-foreground">{t("noListings")}</p>
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {listings.filter((l) => l.kind !== "username").map((listing) => (
                <motion.div key={listing.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex flex-col gap-2">
                  {listing.kind === "case" ? (
                    <CaseListCard listing={listing} customCases={customCases}>
                      <div className="mt-3 w-full space-y-2 text-left">
                        <div className="flex items-center justify-between text-xs text-muted-foreground">
                          <span className="flex min-w-0 items-center gap-1.5">
                <span aria-hidden className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/15 text-[9px] font-bold uppercase text-white">{(listing.sellerName || "?").slice(0, 1)}</span>
                <span className="max-w-[110px] truncate">@{listing.sellerName}</span>
              </span>
                          <span className="font-number font-bold text-primary">{listing.price}{listing.quantity && listing.quantity > 1 ? ` ×${listing.quantity}` : ""} </span>
                        </div>
                        {/* P203 (owner) — built-in case listings show an honest
                            unavailable state instead of a buy button */}
                        {listing.kind === "case" && BUILTIN_CASE_IDS.has(listing.caseId ?? "") ? (
                          <div className="flex h-9 items-center justify-center rounded-xl border border-border/60 text-xs font-semibold text-muted-foreground">{t("caseNotTradeable")}</div>
                        ) : (
                          <ListingAction
                            listing={listing}
                            coins={coins}
                            buyMutation={buyMutation}
                            t={t}
                          />
                        )}
                      </div>
                    </CaseListCard>
                  ) : (
                    <FragmentCard
                      fragmentId={listing.fragmentId}
                      className="flex-1"
                      footer={
                        <div className="mt-3 w-full space-y-2 text-left">
                          <div className="flex items-center justify-between text-xs text-muted-foreground">
                            <span className="flex min-w-0 items-center gap-1.5">
                <span aria-hidden className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/15 text-[9px] font-bold uppercase text-white">{(listing.sellerName || "?").slice(0, 1)}</span>
                <span className="max-w-[110px] truncate">@{listing.sellerName}</span>
              </span>
                            <span className="font-number font-bold text-primary">{listing.price}{listing.quantity && listing.quantity > 1 ? ` ×${listing.quantity}` : ""} </span>
                          </div>
                          <ListingAction
                            listing={listing}
                            coins={coins}
                            buyMutation={buyMutation}
                            t={t}
                          />
                        </div>
                      }
                    />
                  )}
                </motion.div>
              ))}
            </div>
          )}
        </TabsContent>

        {/* Usernames — Telegram-collectible style handle market */}
        <TabsContent value="usernames" className="mt-4 space-y-6">
          <p className="text-sm text-muted-foreground">{t("usernameMarketSubtitle")}</p>

          {/* active username listings */}
          {!usernameListings.length ? (
            <Card className="glass-panel border-border/50">
              <CardContent className="flex flex-col items-center gap-2 py-10 text-center">
                <AtSign className="h-9 w-9 text-muted-foreground/50" />
                <p className="text-sm text-muted-foreground">{t("noListings")}</p>
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {usernameListings.map((listing) => (
                <Card key={listing.id} className="glass-panel flex flex-col items-center gap-2 border-amber-500/40 py-6">
                  <CardContent className="flex flex-col items-center gap-2 py-0">
                    <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-amber-500/40 bg-gradient-to-br from-amber-500/25 via-amber-500/5 to-transparent">
                      <AtSign className="h-7 w-7 text-amber-400" />
                    </div>
                    <p className="max-w-[180px] truncate text-sm font-bold">@{listing.username}</p>
                    <Badge variant="outline" className="rounded-full border-amber-500/40 text-[10px] font-bold uppercase tracking-wider text-amber-300">
                      <Crown className="mr-1 h-2.5 w-2.5" />CEO
                    </Badge>
                    <div className="mt-2 w-full space-y-2 text-left">
                      {/* P150 (owner) — the seller handle (always the owner
                          account on this market) is replaced by the PRICE in
                          dollars: collectible handles are sold for USD, so the
                          card leads with $X.XX instead of "@inspiretrade". */}
                      {/* P187 R3 (owner) — the numeric price lived BOTH here and
                          on the button below; only ONE copy stays: this line is
                          the PRICE (USD) label, the button carries the amount. */}
                      <div className="flex items-center justify-center text-xs text-muted-foreground">
                        <span className="text-[10px] uppercase tracking-wider">{t("priceUsdLabel")}</span>
                      </div>
                      {isAdmin ? (
                        <Button
                          variant="outline"
                          size="sm"
                          className="w-full rounded-xl"
                          disabled={uUnlistMutation.isPending}
                          onClick={() => uUnlistMutation.mutate(listing.id)}
                        >
                          <XCircle className="mr-1.5 h-4 w-4" />{t("cancelListing")}
                        </Button>
                      ) : (
                        <ListingAction listing={listing} coins={coins} buyMutation={buyMutation} t={t} />
                      )}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}

          {/* owner-only sale form */}
          {isAdmin && (
            <Card className="glass-panel border-amber-500/30">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-lg">
                  <Tag className="h-5 w-5 text-amber-400" />
                  {t("sellUsernameTitle")}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="text-xs leading-relaxed text-muted-foreground">{t("sellUsernameHint")}</p>
                <div className="grid gap-3 sm:grid-cols-[1fr_140px]">
                  <Input
                    value={uName}
                    onChange={(e) => setUName(e.target.value.replace(/[^a-zA-Z0-9_]/g, ""))}
                    placeholder="@username"
                    maxLength={20}
                    className="rounded-xl"
                  />
                  <Input
                    type="number"
                    min={MIN_LISTING_PRICE}
                    max={MAX_LISTING_PRICE}
                    step={0.01}
                    value={uPrice}
                    onChange={(e) => setUPrice(e.target.value)}
                    placeholder="0.10"
                    className="rounded-xl"
                  />
                </div>
                <Button
                  className="glass-btn w-full rounded-xl font-semibold"
                  disabled={!/^[a-zA-Z0-9_]{3,20}$/.test(uName.trim()) || !uPriceValid || uListMutation.isPending}
                  onClick={() => uListMutation.mutate()}
                >
                  {uListMutation.isPending ? t("listing") : t("listForSale")}
                </Button>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {/* My listings + sell form */}
        <TabsContent value="mine" className="mt-4 space-y-6">
          <Card className="glass-panel border-border/50">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-lg"><Tag className="h-5 w-5 text-primary" />{t("sellTitle")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* P80 §5 — selling unlocks at Level 5 (server-enforced too);
                  buying stays open to every level */}
              {sellLocked ? (
                <p className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2.5 text-[12px] font-medium leading-snug text-amber-300">
                  {t("sellLockedLevel5").replace("{level}", String(sellLevel))}
                </p>
              ) : ownedSellable.length === 0 && ownedCases.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t("nothingToSell")}</p>
              ) : (
                <>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-muted-foreground">{t("selectSellItem")}</label>
                      <Select value={sellItem} onValueChange={setSellItem}>
                        <SelectTrigger className="w-full rounded-xl"><SelectValue placeholder={t("selectSellItem")} /></SelectTrigger>
                        <SelectContent className="glass-panel border-border/60">
                          {ownedCases.filter((c) => !BUILTIN_CASE_IDS.has(c.caseId)).map((c) => (
                            <SelectItem key={`c-${c.caseId}`} value={`c:${c.caseId}`}>
                              {c.name} ×{c.count}
                            </SelectItem>
                          ))}
                          {ownedSellable.map((fragment) => (
                            <SelectItem key={`f-${fragment.id}`} value={`f:${fragment.id}`}>
                              {fragment.name} ×{inventory?.[fragment.id]}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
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
                  </div>
                  <div className="flex items-center justify-between rounded-xl border border-border/50 bg-card/50 px-4 py-2.5 text-sm">
                    <span className="flex items-center gap-1.5 text-muted-foreground"><Info className="h-4 w-4" />{t("youReceive")}</span>
                    <span className="font-number font-bold text-primary">{receive || "—"} </span>
                  </div>
                  <p className="text-xs text-muted-foreground">{t("marketFeeNote").replace("{fee}", String(MARKET_FEE_PERCENT))}</p>
                  <Button
                    className="glass-btn w-full rounded-xl font-semibold"
                    disabled={!sellItem || !priceValid || listMutation.isPending}
                    onClick={() => listMutation.mutate()}
                  >
                    {listMutation.isPending ? t("listing") : t("listForSale")}
                  </Button>
                </>
              )}
            </CardContent>
          </Card>

          {/* My active listings */}
          <Card className="glass-panel border-border/50">
            <CardHeader className="pb-3">
              <CardTitle className="text-lg">{t("myListings")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {!myListings.length ? (
                <p className="py-4 text-center text-sm text-muted-foreground">{t("noOwnListings")}</p>
              ) : (
                myListings.map((listing) => {
                  const label = listing.kind === "case"
                    ? listing.itemName || (listing.caseId === "inspire" ? CASES.inspire.name : listing.caseId === "gold" ? CASES.gold.name : customCases?.find((c) => c.caseId === listing.caseId)?.name || listing.caseId)
                    : getFragment(listing.fragmentId)?.name || listing.fragmentId;
                  return (
                    <div key={listing.id} className="flex items-center justify-between rounded-xl border border-border/50 bg-card/50 px-4 py-2.5">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">{label}</p>
                        {/* P185 R2 (owner) — bare price, the "USD" word is gone */}
                        <p className="font-number text-xs text-primary">{listing.price}$</p>
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        className="rounded-full"
                        disabled={cancelMutation.isPending}
                        onClick={() => cancelMutation.mutate(listing.id)}
                      >
                        <XCircle className="mr-1 h-4 w-4" />{t("cancelListing")}
                      </Button>
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

/** Market card for a CASE listing (Inspire / Gold / custom) — mirrors FragmentCard's look. */
function CaseListCard({ listing, customCases, children }: {
  listing: MarketListing;
  customCases?: CustomCaseDef[];
  children?: ReactNode;
}) {
  const { t } = useLanguage();
  const isGold = listing.caseId === "gold";
  const isTrading = listing.caseId === "trading";
  const isBuiltin = listing.caseId === "inspire" || isGold || isTrading;
  const def = customCases?.find((c) => c.caseId === listing.caseId);
  const name = listing.itemName
    || (isBuiltin ? CASES[listing.caseId as "inspire" | "gold" | "trading"].name : def?.name || listing.caseId || "");
  const fragmentCount = isBuiltin
    ? CASES[listing.caseId as "inspire" | "gold" | "trading"].fragments.length
    : def?.fragments.length;
  return (
    <Card className={cn(
      "glass-panel flex flex-1 flex-col items-center justify-center gap-2 border py-6",
      isTrading ? "border-emerald-500/40" : isGold ? "border-amber-500/40" : listing.caseId === "inspire" ? "border-primary/30" : "border-sky-500/40",
    )}>
      <CardContent className="flex flex-col items-center gap-2 py-0">
        <div className={cn(
          "flex h-16 w-16 items-center justify-center rounded-2xl border",
          isTrading
            ? "border-emerald-500/40 bg-gradient-to-br from-emerald-500/25 via-emerald-500/5 to-transparent"
            : isGold
              ? "border-amber-500/40 bg-gradient-to-br from-amber-500/25 via-amber-500/5 to-transparent"
              : listing.caseId === "inspire"
                ? "border-primary/30 bg-gradient-to-br from-primary/20 via-primary/5 to-transparent"
                : "border-sky-500/40 bg-gradient-to-br from-sky-500/25 via-sky-500/5 to-transparent",
        )}>
          {isTrading ? <Briefcase className="h-7 w-7 text-emerald-400" /> : isGold ? <Crown className="h-7 w-7 text-amber-400" /> : listing.caseId === "inspire" ? <Gem className="h-7 w-7 text-primary" /> : <Box className="h-7 w-7 text-sky-400" />}
        </div>
        <p className="max-w-[180px] truncate text-sm font-semibold">{name}</p>
        <Badge variant="outline" className="rounded-full border-border/60 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
          {t("caseBadge")} {fragmentCount ? `· ${fragmentCount}` : ""}
        </Badge>
        {children}
      </CardContent>
    </Card>
  );
}

function ListingAction({ listing, coins, buyMutation, t }: {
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
          <span className="text-[11px] text-muted-foreground">× {listing.price} = <b className="text-primary">{total}$</b></span>
        </div>
      )}
      <Button
        size="sm"
        className="glass-btn w-full rounded-xl font-semibold"
        disabled={insufficient || buyMutation.isPending}
        onClick={() => buyMutation.mutate({ listingId: listing.id, quantity: qty })}
      >
        {insufficient ? <span className="font-number">{total}$</span> : <><DollarSign className="mr-1.5 h-4 w-4" />{t("buyButton")}{avail > 1 ? ` (${qty})` : ""}</>}
      </Button>
    </div>
  );
}
