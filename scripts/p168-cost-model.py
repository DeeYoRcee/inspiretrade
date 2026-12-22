#!/usr/bin/env python3
"""P168 — Cloudflare Workers Paid cost model for the InspireTrade migration.
All numbers are ESTIMATES from measured code-path facts (see report)."""
# Measured locally (P168 §G, stubbed feeds): 6.7ms CPU per news invocation.
NEWS_CPU_MS = 6.7
PROXY_CPU_MS = 0.5          # pure passthrough (fetch + header ops)
READER_REQ_PER_DAU_DAY = 50 # article/music/econ extras
ACTIVE_HOURS_PER_DAU = 8    # app open, alert engine polls 1/min
POLL_PER_MIN = 1.0
DAYS = 30

# Cloudflare Workers Paid (Standard) pricing assumptions — VERIFY at deploy:
BASE = 5.0                    # $/month
REQ_INCL = 10_000_000         # requests/month included
CPU_INCL = 30_000_000         # CPU-ms/month included
PRICE_REQ_PER_M = 0.30        # $ per additional million requests
PRICE_CPU_PER_M_MS = 0.02     # $ per additional million CPU-ms (verify)

for dau in (100, 500, 1000):
    poll_req = dau * ACTIVE_HOURS_PER_DAU * 60 * POLL_PER_MIN * DAYS
    reader_req = dau * READER_REQ_PER_DAU_DAY * DAYS
    news_req = poll_req + reader_req
    # passthrough: non-news API calls (trading actions, admin, wallet, quotes fallback…)
    proxy_req = dau * 45 * DAYS  # ~45 non-news API calls per active day (call-site audit)
    total_req = news_req + proxy_req
    news_cpu = news_req * NEWS_CPU_MS
    proxy_cpu = proxy_req * PROXY_CPU_MS
    total_cpu = news_cpu + proxy_cpu
    extra_req = max(0, total_req - REQ_INCL)
    extra_cpu = max(0, total_cpu - CPU_INCL)
    cost = BASE + (extra_req / 1e6) * PRICE_REQ_PER_M + (extra_cpu / 1e6) * PRICE_CPU_PER_M_MS
    print(f"DAU {dau:>5}: news {news_req/1e6:.2f}M req | proxy {proxy_req/1e6:.2f}M | total {total_req/1e6:.2f}M req")
    print(f"          news CPU {news_cpu/1e6:.1f}M ms | proxy CPU {proxy_cpu/1e6:.2f}M ms | total {total_cpu/1e6:.1f}M CPU-ms")
    print(f"          estimated monthly: ${cost:.2f} (base $5 + req ${extra_req/1e6*PRICE_REQ_PER_M:.2f} + cpu ${extra_cpu/1e6*PRICE_CPU_PER_M_MS:.2f})")
    print(f"          subrequests/invocation avg ~10 (feeds+translate+RTDB REST) — Workers limit 50 free / 1000 paid: OK")
