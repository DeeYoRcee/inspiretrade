#!/usr/bin/env python3
"""P138 — (1) the three static wallpapers re-rendered at 4K (3840x2160,
multi-step LANCZOS + per-step sharpen) and made clearly MORE VISIBLE on the
site backdrop (opacity up, veils lightened) + a brighter terminal default;
(2) the deposit approve/reject 500 fixed (TDZ bug: the status-claim
transaction referenced `current`, declared only AFTER the transaction —
every action on a pending request threw ReferenceError); (3) after a P2P
request is submitted the dialog shows Close + Support buttons and the
support chat auto-opens on the request thread.
Usage: python3 p138_impl.py <base-dir>"""
import sys, io, os
from PIL import Image, ImageFilter

BASE = sys.argv[1].rstrip("/") + "/"
def rd(p): return io.open(BASE + p, encoding="utf-8").read()
def wr(p, s): io.open(BASE + p, "w", encoding="utf-8").write(s); print(f"OK  {BASE}{p}")
def rep(s, old, new, what):
    assert s.count(old) == 1, f"{what}: count={s.count(old)}"
    return s.replace(old, new)

# ---------- A. 4K wallpapers (from the original owner uploads) ----------
if os.path.isdir(BASE + "upload"):
    JOBS = [
        ("upload/fallen crown.jfif",   "client/public/backgrounds/fallen-crown.jpg"),
        ("upload/Без названия (2).jfif", "client/public/backgrounds/crimson-moon.jpg"),
        ("upload/Без названия (3).jfif", "client/public/backgrounds/gt3-rs.jpg"),
    ]
    for src, dst in JOBS:
        im = Image.open(BASE + src).convert("RGB")
        for target in [(1472, 828), (2944, 1656), (3840, 2160)]:
            im = im.resize(target, Image.LANCZOS)
            im = im.filter(ImageFilter.UnsharpMask(radius=1.4, percent=60, threshold=2))
        im.save(BASE + dst, quality=80, optimize=True)
        print("ASSET", dst, im.size, os.path.getsize(BASE + dst), "bytes")

# ---------- B. deposits.ts — the approve/reject 500 (TDZ) ----------
p = "api/_src/admin/deposits.ts"; s = rd(p)
s = rep(s, "      transactionRef: action === \"approve\" && current?.kind !== \"prop\" ? `deposit:${id}` : null,",
"""      // P138 fix — read the callback's own value (cur): the old expression
      // referenced `current`, which is declared only AFTER the transaction
      // (TDZ ReferenceError), so EVERY approve/reject of a pending request
      // threw a 500 and the owner could neither approve nor reject.
      transactionRef: action === "approve" && cur?.kind !== "prop" ? `deposit:${id}` : null,""", "deposits TDZ")
wr(p, s)

# ---------- C. GlobalChat — programmatic support summon ----------
p = "client/src/components/chat/GlobalChat.tsx"; s = rd(p)
s = rep(s, "  const [, navigate] = useLocation();",
"""  const [, navigate] = useLocation();

  // P138 — app surfaces can summon the support tab programmatically (the P2P
  // deposit dialog auto-opens the support thread right after a request is
  // submitted): window.dispatchEvent(new CustomEvent("inspire:open-support"))
  useEffect(() => {
    const openSupport = () => { setOpen(true); setTab("support"); };
    window.addEventListener("inspire:open-support", openSupport);
    return () => window.removeEventListener("inspire:open-support", openSupport);
  }, []);""", "GlobalChat event")
wr(p, s)

# ---------- D. P2pDepositDialog — auto-open + Close/Support buttons ----------
p = "client/src/components/wallet/P2pDepositDialog.tsx"; s = rd(p)
s = rep(s, '''      setDone({ reference: String(r?.request?.reference || ""), amount: mode === "prop" ? Math.round(propPriceUsd * 100) / 100 : amt });
      onSubmitted?.();''',
'''      setDone({ reference: String(r?.request?.reference || ""), amount: mode === "prop" ? Math.round(propPriceUsd * 100) / 100 : amt });
      // P138 — the support chat auto-opens on the request thread (the request
      // and the receipt reference are already there), so the user lands right
      // where the owner replies.
      setTimeout(() => window.dispatchEvent(new CustomEvent("inspire:open-support")), 500);
      onSubmitted?.();''', "dialog auto-open")
s = rep(s, '''            <Button className="w-full rounded-xl bg-sky-600 font-semibold text-white hover:bg-sky-500" onClick={() => onOpenChange(false)}>
              {t("close")}
            </Button>''',
'''            <div className="grid grid-cols-2 gap-2">
              <Button
                variant="outline"
                className="rounded-xl font-semibold"
                onClick={() => { window.dispatchEvent(new CustomEvent("inspire:open-support")); onOpenChange(false); }}
              >
                {t("p2pOpenSupport")}
              </Button>
              <Button className="rounded-xl bg-sky-600 font-semibold text-white hover:bg-sky-500" onClick={() => onOpenChange(false)}>
                {t("close")}
              </Button>
            </div>''', "dialog buttons")
wr(p, s)

# ---------- E. language keys (en / ru / uz) ----------
p = "client/src/lib/language-context.tsx"; s = rd(p)
s = rep(s, '  p2pTrackChat: "Track it in the Support Chat — we will reply to you there.",',
'''  p2pTrackChat: "Track it in the Support Chat — we will reply to you there.",
  p2pOpenSupport: "Open Support Chat",''', "lang en")
s = rep(s, '  p2pTrackChat: "Следите за статусом в чате поддержки — мы ответим вам там.",',
'''  p2pTrackChat: "Следите за статусом в чате поддержки — мы ответим вам там.",
  p2pOpenSupport: "Открыть чат поддержки",''', "lang ru")
s = rep(s, '  p2pTrackChat: "Holatni Qo‘llab-quvvatlash chatida kuzatib boring — u yerda javob beramiz.",',
'''  p2pTrackChat: "Holatni Qo‘llab-quvvatlash chatida kuzatib boring — u yerda javob beramiz.",
  p2pOpenSupport: "Qo‘llab-quvvatlash chatini ochish",''', "lang uz")
wr(p, s)

# ---------- F. brighter backdrops (P138 — the wallpapers read too faint) ----------
p = "client/src/components/layout/ThemeBackdrop.tsx"; s = rd(p)
s = rep(s, '''const THEME_IMAGES: Record<string, { src: string; opacity: number; veil: string }> = {
  "fallen-knight": { src: "/backgrounds/fallen-crown.jpg", opacity: 0.45, veil: "linear-gradient(180deg, rgba(10,12,16,0.60), rgba(30,34,44,0.26) 45%, rgba(8,10,14,0.66))" },
  warrior: { src: "/backgrounds/crimson-moon.jpg", opacity: 0.46, veil: "linear-gradient(180deg, rgba(12,6,8,0.58), rgba(60,12,24,0.24) 45%, rgba(10,4,6,0.64))" },
  rb22: { src: "/backgrounds/gt3-rs.jpg", opacity: 0.42, veil: "linear-gradient(180deg, rgba(12,13,16,0.60), rgba(28,30,38,0.26) 45%, rgba(10,11,14,0.64))" },
};''',
'''const THEME_IMAGES: Record<string, { src: string; opacity: number; veil: string }> = {
  // P138 — the owner found the wallpapers too faint behind the UI: the
  // sources are re-rendered at 4K and each image sits brighter (opacity up)
  // under a LIGHTER readability veil — clearly visible, text still crisp.
  "fallen-knight": { src: "/backgrounds/fallen-crown.jpg", opacity: 0.62, veil: "linear-gradient(180deg, rgba(10,12,16,0.42), rgba(30,34,44,0.15) 45%, rgba(8,10,14,0.46))" },
  warrior: { src: "/backgrounds/crimson-moon.jpg", opacity: 0.62, veil: "linear-gradient(180deg, rgba(12,6,8,0.40), rgba(60,12,24,0.13) 45%, rgba(10,4,6,0.44))" },
  rb22: { src: "/backgrounds/gt3-rs.jpg", opacity: 0.58, veil: "linear-gradient(180deg, rgba(12,13,16,0.42), rgba(28,30,38,0.15) 45%, rgba(10,11,14,0.44))" },
};''', "ThemeBackdrop brighter")
wr(p, s)

# ---------- G. terminal chart background default brighter ----------
p = "client/src/components/terminal/PriceChart.tsx"; s = rd(p)
s = rep(s, "const opacity = Math.min(1, Math.max(0, mergedSettings.bgOpacity ?? 0.45));",
"const opacity = Math.min(1, Math.max(0, mergedSettings.bgOpacity ?? 0.55)); // P138 — brighter default", "PriceChart default")
wr(p, s)
p = "client/src/components/terminal/InstrumentSettingsPanel.tsx"; s = rd(p)
assert s.count("global.bgOpacity ?? 0.45") == 2, "settings defaults"
s = s.replace("global.bgOpacity ?? 0.45", "global.bgOpacity ?? 0.55")
wr(p, s)

print("P138 APPLIED TO", BASE)
