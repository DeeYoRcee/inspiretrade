#!/usr/bin/env python3
"""P135 PART B — client: prop purchase via P2P Credit Card Transfer.
- P2pDepositDialog gains a prop mode (fixed server-priced amount, purchase
  labels, p2p-prop endpoint);
- PropPurchaseDialog gets the third payment method (P2P) opening the dialog;
- AdminPage rows show the Prop badge;
- translations: label rename + new prop keys (en/ru/uz; ar falls back)."""
import io

BASE = "/home/z/my-project/"
def rd(p): return io.open(BASE + p, encoding="utf-8").read()
def wr(p, s): io.open(BASE + p, "w", encoding="utf-8").write(s); print(f"OK  {p}")
def rep(s, old, new, what):
    if old not in s:
        assert new in s, f"{what}: neither old nor new present"
        return s
    assert s.count(old) == 1, f"{what}: multiple"
    return s.replace(old, new)

# ================= P2pDepositDialog — prop mode =================
p = "client/src/components/wallet/P2pDepositDialog.tsx"
s = rd(p)
s = rep(s, '''export function P2pDepositDialog({ open, onOpenChange, onSubmitted }: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onSubmitted?: () => void;
}) {''',
'''export function P2pDepositDialog({ open, onOpenChange, onSubmitted, mode = "deposit", propSpec = null, propPriceUsd = 0, propLabel }: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onSubmitted?: () => void;
  /** P135 — "prop" turns the dialog into the challenge-purchase flow */
  mode?: "deposit" | "prop";
  /** the validated spec sent to p2p-prop (built by PropPurchaseDialog) */
  propSpec?: Record<string, unknown> | null;
  /** display-only: the SERVER price (PropPurchaseDialog's computed value) */
  propPriceUsd?: number;
  propLabel?: string;
}) {''', "dialog props")
s = rep(s, '''  const submit = async () => {
    if (!plan || !cfg) return;
    const amt = Math.floor(Number(amount) || 0);
    if (!Number.isFinite(amt) || amt < MIN_DEPOSIT) {
      toast({ title: t("error"), description: t("depositAmountTooSmall") || `Minimum deposit is $${MIN_DEPOSIT}`, variant: "destructive" });
      return;
    }
    setSubmitting(true);
    try {
      const rid = await uploadReceipt();
      if (!rid) { setSubmitting(false); return; }
      const r = await authedFetch<{ ok?: boolean; request?: { reference?: string; amount?: number } }>(
        "/api/wallet?action=deposit",
        { amount: amt, method: "p2p", plan, receiptId: rid, note: note.trim() },
      );
      setDone({ reference: String(r?.request?.reference || ""), amount: amt });
      onSubmitted?.();
    } catch (e: any) {
      toast({ title: t("serverError"), description: String(e?.message || ""), variant: "destructive" });
    } finally {
      setSubmitting(false);
    }
  };''',
'''  const submit = async () => {
    if (!plan || !cfg) return;
    const amt = Math.floor(Number(amount) || 0);
    if (mode === "deposit" && (!Number.isFinite(amt) || amt < MIN_DEPOSIT)) {
      toast({ title: t("error"), description: t("depositAmountTooSmall") || `Minimum deposit is $${MIN_DEPOSIT}`, variant: "destructive" });
      return;
    }
    if (mode === "prop" && !propSpec) return;
    setSubmitting(true);
    try {
      const rid = await uploadReceipt();
      if (!rid) { setSubmitting(false); return; }
      const r = mode === "prop"
        ? await authedFetch<{ ok?: boolean; request?: { reference?: string; amount?: number } }>(
            "/api/wallet?action=p2p-prop",
            { spec: propSpec, plan, receiptId: rid, note: note.trim() },
          )
        : await authedFetch<{ ok?: boolean; request?: { reference?: string; amount?: number } }>(
            "/api/wallet?action=deposit",
            { amount: amt, method: "p2p", plan, receiptId: rid, note: note.trim() },
          );
      setDone({ reference: String(r?.request?.reference || ""), amount: mode === "prop" ? Math.round(propPriceUsd * 100) / 100 : amt });
      onSubmitted?.();
    } catch (e: any) {
      toast({ title: t("serverError"), description: String(e?.message || ""), variant: "destructive" });
    } finally {
      setSubmitting(false);
    }
  };''', "dialog submit")
s = rep(s, '''  const card = plan === "visa" ? cfg?.visa ?? null : plan === "uzcard" ? cfg?.uzcard ?? null : null;
  const amountNum = Math.floor(Number(amount) || 0);
  const canSubmit = !!plan && !!card && amountNum >= MIN_DEPOSIT && (!!receiptId || (!!file && !!preview)) && !uploading && !submitting;''',
'''  const card = plan === "visa" ? cfg?.visa ?? null : plan === "uzcard" ? cfg?.uzcard ?? null : null;
  const amountNum = Math.floor(Number(amount) || 0);
  const canSubmit = !!plan && !!card && (mode === "prop" || amountNum >= MIN_DEPOSIT) && (!!receiptId || (!!file && !!preview)) && !uploading && !submitting;''', "dialog canSubmit")
s = rep(s, '''          <DialogTitle className="flex items-center gap-2 text-lg">
            <Landmark className="h-5 w-5 text-sky-400" />
            {t("p2pTitle")}
          </DialogTitle>''',
'''          <DialogTitle className="flex items-center gap-2 text-lg">
            <Landmark className="h-5 w-5 text-sky-400" />
            {mode === "prop" ? t("p2pPropTitle") : t("p2pTitle")}
          </DialogTitle>''', "dialog title")
s = rep(s, '''                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-muted-foreground">{t("p2pAmount")}</label>
                  <Input
                    type="number"
                    min={MIN_DEPOSIT}
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder={`${MIN_DEPOSIT}`}
                    className="h-11 rounded-xl"
                  />
                </div>''',
'''                {mode === "prop" ? (
                  <div className="flex items-center justify-between rounded-xl border border-border/50 bg-background/50 px-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold">{propLabel || t("buyChallengeTitle")}</p>
                      <p className="text-[11px] text-muted-foreground">{t("p2pPropAmountLabel")}</p>
                    </div>
                    <p className="font-number shrink-0 text-lg font-black text-amber-400">${propPriceUsd}</p>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-muted-foreground">{t("p2pAmount")}</label>
                    <Input
                      type="number"
                      min={MIN_DEPOSIT}
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      placeholder={`${MIN_DEPOSIT}`}
                      className="h-11 rounded-xl"
                    />
                  </div>
                )}''', "dialog amount/prop price row")
s = rep(s, '''                  {uploading ? t("p2pUploading") : submitting ? t("depositing") : t("p2pSubmit")}''',
'''                  {uploading ? t("p2pUploading") : submitting ? t("depositing") : mode === "prop" ? t("p2pPropSubmit") : t("p2pSubmit")}''', "dialog submit label")
s = rep(s, '''            <p className="text-base font-bold text-foreground">{t("p2pSubmittedTitle")}</p>
            <p className="text-sm leading-relaxed text-muted-foreground">{t("p2pSubmittedBody")}</p>''',
'''            <p className="text-base font-bold text-foreground">{t("p2pSubmittedTitle")}</p>
            <p className="text-sm leading-relaxed text-muted-foreground">
              {mode === "prop" ? t("p2pPropSubmittedBody") : t("p2pSubmittedBody")}
            </p>''', "dialog confirmation body")
wr(p, s)

# ================= PropPurchaseDialog — third method =================
p = "client/src/components/prop/PropPurchaseDialog.tsx"
s = rd(p)
s = rep(s, 'import { Flame, CreditCard, Wallet as WalletIcon, AlertTriangle } from "lucide-react";',
          'import { Flame, CreditCard, Landmark, Wallet as WalletIcon, AlertTriangle } from "lucide-react";', "prop icons")
s = rep(s, '''import { computePropPriceUsd, formatUsdAmount, type PropKind } from "@shared/wallet";''',
'''import { computePropPriceUsd, formatUsdAmount, type PropKind } from "@shared/wallet";
import { P2pDepositDialog } from "@/components/wallet/P2pDepositDialog";''', "prop dialog import")
s = rep(s, '  const [payWith, setPayWith] = useState<"wallet" | "card">("wallet");',
'''  const [payWith, setPayWith] = useState<"wallet" | "card" | "p2p">("wallet");
  // P135 — the P2P Credit Card Transfer purchase dialog (receipt → owner
  // approval creates the account; nothing activates on submission)
  const [p2pOpen, setP2pOpen] = useState(false);
  const [p2pSpec, setP2pSpec] = useState<Record<string, unknown> | null>(null);''', "prop state")
s = rep(s, '''            {/* PART 6 — payment method (P134: wallet balance or the 402pay card rail) */}
            <div className="grid gap-2 grid-cols-2">''',
'''            {/* PART 6 — payment method (P135: wallet balance, the 402pay card
                rail, or a manual P2P Credit Card Transfer with receipt) */}
            <div className="grid gap-2 grid-cols-3">''', "prop grid")
s = rep(s, '''                <span className="flex items-center gap-1.5 text-xs font-bold"><CreditCard className="h-4 w-4 text-sky-400" />{t("payWithCard")}</span>
                <span className="text-[11px] text-muted-foreground">402pay</span>
              </button>
            </div>''',
'''                <span className="flex items-center gap-1.5 text-xs font-bold"><CreditCard className="h-4 w-4 text-sky-400" />{t("payWithCard")}</span>
                <span className="text-[11px] text-muted-foreground">402pay</span>
              </button>
              <button
                onClick={() => setPayWith("p2p")}
                className={cn(
                  "flex flex-col items-start gap-1 rounded-xl border px-3 py-2.5 text-left transition-all",
                  payWith === "p2p" ? "border-primary/60 bg-primary/10" : "border-border/60 bg-card/40 hover:border-primary/40",
                )}
              >
                <span className="flex items-center gap-1.5 text-xs font-bold"><Landmark className="h-4 w-4 text-emerald-400" />P2P</span>
                <span className="text-[11px] text-muted-foreground">{t("payWithP2pShort")}</span>
              </button>
            </div>''', "prop p2p chip")
s = rep(s, '''            <Button
              size="lg"
              className="w-full rounded-xl bg-emerald-500 font-semibold text-black hover:bg-emerald-400"
              disabled={orderMutation.isPending || (payWith === "wallet" && insufficient)}
              onClick={() => orderMutation.mutate()}
            >
              {orderMutation.isPending ? t("processing") : `${t("payNow")} · ${formatUsdAmount(priceUsd)}`}
            </Button>''',
'''            <Button
              size="lg"
              className="w-full rounded-xl bg-emerald-500 font-semibold text-black hover:bg-emerald-400"
              disabled={orderMutation.isPending || (payWith === "wallet" && insufficient)}
              onClick={() => {
                if (payWith === "p2p") {
                  setP2pSpec({ ...spec, burnAfterPayout, orderKey: typeof crypto !== "undefined" && typeof crypto.randomUUID === "function" ? crypto.randomUUID() : `k${Date.now()}${Math.random().toString(36).slice(2, 12)}` });
                  setP2pOpen(true);
                  return;
                }
                orderMutation.mutate();
              }}
            >
              {orderMutation.isPending ? t("processing") : payWith === "p2p" ? t("payWithP2pBtn") : `${t("payNow")} · ${formatUsdAmount(priceUsd)}`}
            </Button>''', "prop CTA routing")
s = rep(s, '''      </DialogContent>
    </Dialog>
  );
}''',
'''      </DialogContent>
      {/* P135 — the manual P2P Credit Card Transfer purchase dialog (reuses
          the deposit dialog in prop mode: card details, private receipt
          upload, submit-for-review; the account is created ONLY on approval) */}
      <P2pDepositDialog
        mode="prop"
        open={p2pOpen}
        onOpenChange={setP2pOpen}
        propSpec={p2pSpec}
        propPriceUsd={priceUsd}
        propLabel={spec?.label}
      />
    </Dialog>
  );
}''', "prop dialog render")
wr(p, s)

# ================= AdminPage — kind badge =================
p = "client/src/pages/AdminPage.tsx"
s = rd(p)
s = rep(s, '''  /** P134 — P2P request enrichment (username/receipt/plan/note/reference) */
  username?: string | null;''',
'''  /** P134 — P2P request enrichment (username/receipt/plan/note/reference) */
  kind?: "deposit" | "prop" | null;
  /** P135 — the challenge snapshot when kind === "prop" */
  prop?: { label?: string; size?: number } | null;
  orderId?: string | null;
  username?: string | null;''', "admin DepositReq fields")
s = rep(s, '''                    <p className="font-number text-sm font-bold text-amber-400">
                      {d.amount} USD
                      <span className="ml-2 text-[11px] font-normal text-muted-foreground">
                        {d.methodLabel}{d.plan ? ` · ${d.plan === "visa" ? "Visa" : "Uzcard"}` : ""} · {d.username ? `@${d.username}` : `uid ${d.uid.slice(0, 8)}…`}
                      </span>
                    </p>''',
'''                    <p className="font-number text-sm font-bold text-amber-400">
                      {d.amount} USD
                      <span className="ml-2 text-[11px] font-normal text-muted-foreground">
                        {d.methodLabel}{d.plan ? ` · ${d.plan === "visa" ? "Visa" : "Uzcard"}` : ""}{d.kind === "prop" ? ` · ${t("p2pPropBadge")}${d.prop?.label ? ` (${d.prop.label})` : ""}` : ""} · {d.username ? `@${d.username}` : `uid ${d.uid.slice(0, 8)}…`}
                      </span>
                    </p>''', "admin row kind badge")
wr(p, s)

# ================= translations =================
p = "client/src/lib/language-context.tsx"
s = rd(p)
# EN rename + new keys
s = rep(s, '  payWithP2p: "P2P / Bank Card Transfer",\n  payWithP2pBtn: "Open P2P transfer",\n  p2pTitle: "P2P / Bank Card Transfer",',
'''  payWithP2p: "P2P Credit Card Transfer",
  payWithP2pShort: "Card transfer",
  payWithP2pBtn: "Open P2P transfer",
  p2pTitle: "P2P Credit Card Transfer",''', "lang EN rename")
s = rep(s, '  p2pInstructions: "Payment instructions",',
'''  p2pInstructions: "Payment instructions",
  p2pPropTitle: "P2P Credit Card Transfer — Challenge Purchase",
  p2pPropAmountLabel: "Challenge price (fixed, server-computed)",
  p2pPropSubmit: "I HAVE PAID — SUBMIT PURCHASE",
  p2pPropSubmittedBody: "Your purchase request has been submitted. Please wait for owner verification — your challenge account will be created after approval.",
  p2pPropBadge: "Prop purchase",''', "lang EN prop keys")
# RU
s = rep(s, '  payWithP2p: "P2P / Банковский перевод",\n  payWithP2pBtn: "Открыть P2P перевод",\n  p2pTitle: "P2P / Банковский перевод",',
'''  payWithP2p: "P2P Перевод на карту",
  payWithP2pShort: "Перевод на карту",
  payWithP2pBtn: "Открыть P2P перевод",
  p2pTitle: "P2P Перевод на карту",''', "lang RU rename")
s = rep(s, '  p2pInstructions: "Инструкция по оплате",',
'''  p2pInstructions: "Инструкция по оплате",
  p2pPropTitle: "P2P Перевод на карту — покупка челленджа",
  p2pPropAmountLabel: "Стоимость челленджа (фикс., сервер)",
  p2pPropSubmit: "Я ОПЛАТИЛ — ОТПРАВИТЬ ПОКУПКУ",
  p2pPropSubmittedBody: "Заявка на покупку отправлена. Пожалуйста, дождитесь подтверждения владельца — аккаунт будет создан после подтверждения.",
  p2pPropBadge: "Покупка челленджа",''', "lang RU prop keys")
# UZ
s = rep(s, '  payWithP2p: "P2P / Bank kartaga o‘tkazma",\n  payWithP2pBtn: "P2P o‘tkazmani ochish",\n  p2pTitle: "P2P / Bank kartaga o‘tkazma",',
'''  payWithP2p: "P2P Karta orqali o‘tkazma",
  payWithP2pShort: "Kartaga o‘tkazma",
  payWithP2pBtn: "P2P o‘tkazmani ochish",
  p2pTitle: "P2P Karta orqali o‘tkazma",''', "lang UZ rename")
s = rep(s, '  p2pInstructions: "To‘lov yo‘riqnomasi",',
'''  p2pInstructions: "To‘lov yo‘riqnomasi",
  p2pPropTitle: "P2P Karta o‘tkazmasi — challenge xaridi",
  p2pPropAmountLabel: "Challenge narxi (fikslangan, server)",
  p2pPropSubmit: "TO‘LADIM — XARIDNI YUBORISH",
  p2pPropSubmittedBody: "Xarid arizangiz yuborildi. Iltimos, egasi tasdiqlashini kutib turing — tasdiqlangach hisobingiz yaratiladi.",
  p2pPropBadge: "Challenge xaridi",''', "lang UZ prop keys")
wr(p, s)

# ================= WalletPage cosmetic comment rename =================
p = "client/src/pages/WalletPage.tsx"
s = rd(p)
s = s.replace("P2P / Bank Card Transfer", "P2P Credit Card Transfer")
wr(p, s)
import subprocess
out = subprocess.run(["grep", "-rn", "Bank Card Transfer", "client/src"], capture_output=True, text=True).stdout.strip()
print("CLIENT 'Bank Card Transfer' residual:", len([x for x in out.split("\n") if x]))
