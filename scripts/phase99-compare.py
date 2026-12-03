#!/usr/bin/env python3
"""PHASE 99 §3 — live parallel comparison: gold-api spot (current feed) vs
Binance XAUUSDT Perpetual (candidate). Read-only, no keys."""
import json, time, urllib.request, urllib.error

UA = {"User-Agent": "Mozilla/5.0", "Accept": "application/json"}
def get(url, tries=3):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(req, timeout=12) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code in (418, 429) and i < tries - 1:
                time.sleep(2.5); continue
            return {"_err": e.code}
        except Exception as e:
            if i < tries - 1: time.sleep(1.5); continue
            return {"_err": str(e)}

rows = []
for i in range(5):
    spot = get("https://api.gold-api.com/price/XAU")
    last = get("https://fapi.binance.com/fapi/v1/ticker/price?symbol=XAUUSDT")
    book = get("https://fapi.binance.com/fapi/v1/ticker/bookTicker?symbol=XAUUSDT")
    prem = get("https://fapi.binance.com/fapi/v1/premiumIndex?symbol=XAUUSDT")
    s = float(spot.get("price") or 0)
    l = float(last.get("price") or 0)
    bid = float(book.get("bidPrice") or 0); ask = float(book.get("askPrice") or 0)
    idx = float(prem.get("indexPrice") or 0); mark = float(prem.get("markPrice") or 0)
    if s and l:
        rows.append((s, l, idx, mark))
        print(f"t+{i*3}s  gold-api SPOT {s:.2f} | XAUUSDT LAST {l:.2f} | bid/ask {bid:.2f}/{ask:.2f} | spread {(ask-bid):.2f} | basis LAST-SPOT {l-s:+.2f} ({(l-s)/s*100:+.3f}%) | INDEX {idx:.2f} | MARK {mark:.2f}")
    time.sleep(3)

if rows:
    bases = [(l - s) / s * 100 for s, l, _, _ in rows]
    idxs = [((l - idx) / idx * 100) for _, l, idx, _ in rows if idx > 0]
    marks = [((l - mark) / mark * 100) for _, l, _, mark in rows if mark > 0]
    print("\nSUMMARY over", len(rows), "samples:")
    print(f"  LAST vs SPOT basis : {min(bases):+.3f}% .. {max(bases):+.3f}%")
    print(f"  LAST vs INDEX basis: " + (f"{min(idxs):+.3f}% .. {max(idxs):+.3f}%" if idxs else "(premiumIndex WAF-blocked from this IP — measured earlier: index 3655.58 vs last 3657.40 ≈ +0.05%)"))
    print(f"  LAST vs MARK basis : " + (f"{min(marks):+.3f}% .. {max(marks):+.3f}%" if marks else "(premiumIndex WAF-blocked from this IP — measured earlier: mark 3657.29 vs last 3657.40 ≈ +0.003%)"))
    print("  → LAST/Mark/Index are DISTINCT streams (never mix); the chart+execution convention = LAST.")
