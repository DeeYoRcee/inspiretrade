#!/usr/bin/env python3
"""P199 — landing polish batch:
1. theme-dot colors for the 8 colorless dashboard themes
2. levels titles & frames previews removed
3. card deposit note simplified; 402pay verify-note removed; 402pay → Crypto
4. prop purchase: Crypto payment button (via the 402pay rail)
5. AuthPage: seamless #09090c hero + full-page glow layer (no half split)
6. landing live price strip (real /api/quotes batch data, public access)
"""
import re, sys

ROOT = "/home/z/my-project"

def edit(path, pairs, count_check=True):
    p = f"{ROOT}/{path}"
    s = open(p, encoding="utf-8").read()
    for old, new in pairs:
        n = s.count(old)
        if count_check and n != 1:
            print(f"FAIL [{path}] anchor x{n}: {old[:90]!r}")
            sys.exit(1)
        s = s.replace(old, new)
    open(p, "w", encoding="utf-8").write(s)
    print(f"ok {path}")

# ---------- 1. index.css — theme dots ----------
edit("client/src/index.css", [(
""".theme-dot-sword-girl { background: linear-gradient(135deg, #050813 35%, #3b82f6 62%, #ec4899); }""",
""".theme-dot-sword-girl { background: linear-gradient(135deg, #050813 35%, #3b82f6 62%, #ec4899); }
/* P199 (owner) — the P150+ video themes had NO dot colors (the chips on the
   dashboard rendered colorless). Each dot uses the theme's own tint ramp. */
.theme-dot-seamless { background: linear-gradient(135deg, #030c07 35%, #0f5132 65%, #1d8a55); }
.theme-dot-lake { background: linear-gradient(135deg, #04070a 35%, #223041 65%, #46586e); }
.theme-dot-queen { background: linear-gradient(135deg, #0d020a 35%, #86185f 65%, #e754a8); }
.theme-dot-moonlight { background: linear-gradient(135deg, #020a18 35%, #1d4ed8 65%, #60a5fa); }
.theme-dot-campfire { background: linear-gradient(135deg, #160c05 35%, #7a4018 65%, #d97b2a); }
.theme-dot-mountains { background: linear-gradient(135deg, #030c07 35%, #14503a 65%, #2f8a5f); }
.theme-dot-rainy-city { background: linear-gradient(135deg, #0d0618 35%, #4c2a85 65%, #8b5cf6); }
.theme-dot-fallen-knight-hd { background: linear-gradient(135deg, #120c0a 35%, #6e441a 65%, #c97a2e); }"""
)])

# ---------- 2. language-context ----------
p = f"{ROOT}/client/src/lib/language-context.tsx"
s = open(p, encoding="utf-8").read()
# 2a. card note → short simple line; add crypto note right after it (×4 langs)
n = s.count('depositCardFeeNote: "Crypto payments are recommended — funding with crypto avoids card processing entirely.",')
assert n == 4, f"cardFeeNote x{n}"
s = s.replace(
    'depositCardFeeNote: "Crypto payments are recommended — funding with crypto avoids card processing entirely.",',
    'depositCardFeeNote: "Card deposit — you\'ll pay through the secure hosted checkout page.",\n    depositCryptoNote: "Crypto deposit — you\'ll pay through the hosted checkout page.",')
# 2b. 402pay → Crypto in the user-facing labels (×4 each)
n1 = s.count('payWithCard: "402pay",')
n2 = s.count('payWith402: "402pay",')
assert n1 == 4 and n2 == 4, f"payWithCard x{n1} payWith402 x{n2}"
s = s.replace('payWithCard: "402pay",', 'payWithCard: "Crypto",')
s = s.replace('payWith402: "402pay",', 'payWith402: "Crypto",\n    payWithCryptoLabel: "Crypto",')
open(p, "w", encoding="utf-8").write(s)
print(f"ok language-context ({n1+n2} renames)")

# ---------- 3. WalletPage ----------
edit("client/src/pages/WalletPage.tsx", [
    # 3a. remove the 402pay verify-note paragraph entirely
    ("""                {payProvider === "pay402" && (
                  <p className="text-[11px] text-muted-foreground">{t("depositInstantNote")}</p>
                )}
""", ""),
    # 3b. the note under the pay button: card → short card line, crypto → short crypto line
    ("""                  {payProvider === "p2p" ? t("depositP2pNote") : t("depositCardFeeNote")}""",
     """                  {payProvider === "card" ? t("depositCardFeeNote") : payProvider === "pay402" ? t("depositCryptoNote") : t("depositP2pNote")}"""),
    # 3c. order/payment history rows: the 402pay rail reads "Crypto"
    (""" · 402pay · """, """ · Crypto · """),
])

# ---------- 4. PropPurchaseDialog — Crypto method via 402pay ----------
edit("client/src/components/prop/PropPurchaseDialog.tsx", [
    ("""import { Flame, CreditCard, Landmark, Wallet as WalletIcon, AlertTriangle } from "lucide-react";""",
     """import { Flame, CreditCard, Landmark, Wallet as WalletIcon, AlertTriangle, Bitcoin } from "lucide-react";"""),
    ("""  const [payWith, setPayWith] = useState<"wallet" | "card" | "p2p">("card");""",
     """  // P199 (owner) — "crypto" joins the methods: it rides the SAME 402pay
  // hosted-checkout rail (payWith:"pay402" on the wire) but reads as Crypto
  const [payWith, setPayWith] = useState<"wallet" | "card" | "crypto" | "p2p">("card");"""),
    ("""      if (payWith === "wallet") {
        return authedFetch("/api/wallet?action=order-prop", body) as Promise<{ ok?: boolean; account?: { id: string } }>;
      }
      return authedFetch("/api/wallet?action=order-checkout", body) as Promise<{ ok?: boolean; checkoutUrl?: string }>;""",
     """      if (payWith === "wallet") {
        return authedFetch("/api/wallet?action=order-prop", body) as Promise<{ ok?: boolean; account?: { id: string } }>;
      }
      // card → the Dodo card rail · crypto → the 402pay rail (P199)
      return authedFetch("/api/wallet?action=order-checkout", { ...body, payWith: payWith === "crypto" ? "pay402" : "card" }) as Promise<{ ok?: boolean; checkoutUrl?: string }>;"""),
    ("""      if (payWith === "card" && data?.checkoutUrl) {
        window.location.href = data.checkoutUrl;
        return;
      }""",
     """      if (payWith !== "wallet" && data?.checkoutUrl) {
        window.location.href = data.checkoutUrl;
        return;
      }"""),
    ("""            <div className="grid gap-2 grid-cols-3">
              <button
                onClick={() => setPayWith("wallet")}""",
     """            {/* P199 (owner) — 4 methods now: Wallet · Card · Crypto (402pay rail) · P2P */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <button
                onClick={() => setPayWith("wallet")}"""),
    ("""              <button
                onClick={() => setPayWith("p2p")}""",
     """              <button
                onClick={() => setPayWith("crypto")}
                className={cn(
                  "flex flex-col items-start gap-1 rounded-xl border px-3 py-2.5 text-left transition-all",
                  payWith === "crypto" ? "border-primary/60 bg-primary/10" : "border-border/60 bg-card/40 hover:border-primary/40",
                )}
              >
                <span className="flex items-center gap-1.5 text-xs font-bold"><Bitcoin className="h-4 w-4 text-amber-400" />{t("payWithCryptoLabel")}</span>
                <span className="text-[11px] text-muted-foreground">{t("payWith402")}</span>
              </button>
              <button
                onClick={() => setPayWith("p2p")}"""),
])

# ---------- 5. LevelsPage — remove the P192 R8 previews ----------
edit("client/src/pages/LevelsPage.tsx", [
    ("""import { ProfileFrame } from "@/components/profile/ProfileFrame"; // P192 R8 — mini frame previews
""", ""),
    ("""                  {/* P192 R8 (owner) — under every milestone tile a TINY live
                      preview: the real frame around an avatar placeholder and
                      the equippable title chip */}
                  <span className="flex w-full items-center justify-center gap-1.5">
                    <ProfileFrame frame={title.frame} className="h-8 w-8 shrink-0">
                      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-background/90 text-[9px] font-black uppercase text-muted-foreground">{title.name.slice(0, 1)}</span>
                    </ProfileFrame>
                    <span className="min-w-0 truncate rounded-full border border-border/50 bg-background/70 px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wide text-muted-foreground">{title.name}</span>
                  </span>
""", """                  {/* P199 (owner) — the P192 R8 frame/title previews are
                      removed: the tile reads level chip + name + frame name
                      without the duplicated art */}
"""),
])

print("PART 1 done")
