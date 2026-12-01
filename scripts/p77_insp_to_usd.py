#!/usr/bin/env python3
"""P77 — finish the P76 INSP→USD interface cleanup.

P76 removed INSP from the wallet/payment VALUE math (1 INSP = $1) but left
13 translation values containing the literal "INSP" (Deposit INSP, Withdraw
INSP, Price (INSP), …) in all four locales (en/ru/uz/ar). This script
rewrites those values to USD in place, then reports any leftovers.
"""
import re
import pathlib

PATH = pathlib.Path("/home/z/my-project/client/src/lib/language-context.tsx")

KEYS = [
    "adminCoins", "claimSuccessDescription", "depositHowItWorks",
    "depositMethodCrypto", "depositTitle", "giftCoins", "inspireBalance",
    "insufficientCoins", "marketSubtitle", "priceLabel", "streakBonusNote",
    "walletSubtitle", "withdrawTitle",
]

src = PATH.read_text(encoding="utf-8")
total = 0
for key in KEYS:
    # match `key: "…INSP…"` (value stays on one line in every locale block)
    pattern = re.compile(r'(\b' + key + r'\b:\s*")([^"]*INSP[^"]*)(")')

    def repl(m: re.Match) -> str:
        global total
        value = m.group(2).replace("INSP", "USD")
        total += 1
        return m.group(1) + value + m.group(3)

    src, n = pattern.subn(repl, src)
    print(f"{key}: {n} value(s) rewritten")

# wording polish after the mechanical swap
src = src.replace("USD coins.", "USD.")          # marketSubtitle "…using USD coins."
src = src.replace("USD coinlari bilan", "USD bilan")

PATH.write_text(src, encoding="utf-8")
print(f"total rewritten: {total}")

leftovers = [ln for ln in src.splitlines() if "INSP" in ln]
print(f"lines still containing INSP: {len(leftovers)}")
for ln in leftovers[:5]:
    print("  …", ln.strip()[:120])
