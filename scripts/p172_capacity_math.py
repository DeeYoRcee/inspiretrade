#!/usr/bin/env python3
"""P172 — capacity & cost estimation for Vercel Pro (fra1) + Firebase.

Assumptions (documented in the report; nothing measured = estimate):
- DAU = 20% of MAU (trading-platform daily habit), range 15-25%.
- Peak concurrency = 15% of DAU simultaneous active tabs, avg over day = peak/4.
- Poll inventory per signed-in active tab (from the code audit):
    evaluate   : every 10s   while a trading page is open; active-CPU 60 ms
    chart poll : every 2s per open forex chart (heavy users only); CPU 25 ms
    term quote : every 3s per symbol while terminal open (heavy); CPU 30 ms
    snapshot   : every 45s per signed-in tab; CPU 80 ms (cache-hit basis)
    news       : every 45s per visitor (incl. logged-out); CPU 12 ms hit / 1.5 s cold
    leaderboard: every 60s per dashboard; CPU 120 ms hit / 250 ms cold
    payout     : every 60s per dashboard; CPU 15 ms
- Visitor mix: light 55% (6 min/day, dashboard), normal 30% (25 min/day,
  dashboard + 25% time terminal with 1 chart), heavy 15% (120 min/day,
  terminal whole time, 2 charts + execution panel).
- Logged-out pageviews add news-only load: 2.5 pageviews/MAU/day, 2 min avg.
- Fluid: Active CPU $0.184/h (fra1), memory $0.0152/GB-h, invocations $0.60/1M.
  Instances ≈ avg in-flight / 6 (concurrency), 1 GB each, alive while in-flight.
- Pro: $20/mo plan + $20 usage credit. Firestore: $0.06/100K reads,
  $0.18/100K writes (Blaze, after free tier). RTDB: 360 MB/day free download,
  $1/GB after; storage $5/GB after 1 GB.
"""
import json

CPU = {"evaluate": 60, "chart": 25, "quote": 30, "snapshot": 80,
       "news_hit": 12, "news_cold": 1500, "leader_hit": 120, "leader_cold": 250,
       "payout": 15, "spot_flush": 20}

def tier_profile(tier: str):
    """returns (sessions/day, minutes/day, charts_open_frac, terminal_frac)"""
    return {
        "light":  (1,   6,   0.0,  0.0),
        "normal": (2,  25,   0.25, 0.25),
        "heavy":  (2, 120,   1.0,  1.0),
    }[tier]

def month_for_mau(mau: int, inflight_avg: float, mix=(0.55, 0.30, 0.15), dau_frac=0.20):
    dau = mau * dau_frac
    tiers = dict(zip(("light", "normal", "heavy"), mix))
    sec_day = {"light": 0, "normal": 0, "heavy": 0}
    inv = {"evaluate": 0.0, "chart": 0.0, "quote": 0.0, "snapshot": 0.0,
           "news": 0.0, "leaderboard": 0.0, "payout": 0.0}
    cpu_ms_day = 0.0

    # signed-in tab-minutes per tier per day
    tab_minutes = {}
    for tier, frac in tiers.items():
        users = mau * frac
        _, mins, _, _ = tier_profile(tier)
        tab_minutes[tier] = users * dau_frac * mins  # dau-scaled tab-minutes/day

    for tier, tmin in tab_minutes.items():
        users_dau = mau * tiers[tier] * dau_frac
        _, mins, chart_frac, term_frac = tier_profile(tier)
        secs = tmin * 60
        # evaluate: whole trading-page session (dashboard counts)
        n_eval = secs / 10
        inv["evaluate"] += n_eval
        cpu_ms_day += n_eval * CPU["evaluate"]
        # snapshot / leaderboard / payout ride the dashboard
        n_snap = secs / 45
        inv["snapshot"] += n_snap; cpu_ms_day += n_snap * CPU["snapshot"]
        n_leader = secs / 60
        inv["leaderboard"] += n_leader; cpu_ms_day += n_leader * CPU["leader_hit"]
        n_payout = secs / 60
        inv["payout"] += n_payout; cpu_ms_day += n_payout * CPU["payout"]
        # terminal-only polls
        term_secs = secs * term_frac
        if term_secs > 0:
            charts = 1 if tier != "heavy" else 2
            n_chart = term_secs * chart_frac * charts / 2
            inv["chart"] += n_chart; cpu_ms_day += n_chart * CPU["chart"]
            n_quote = term_secs / 3
            inv["quote"] += n_quote; cpu_ms_day += n_quote * CPU["quote"]

    # news polls: every visitor (signed-in tab-minutes above + logged-out)
    logged_out_mins = mau * 2.5 * 2  # pageviews × avg dwell
    total_visitor_secs = sum(tab_minutes.values()) * 60 + logged_out_mins * 60
    n_news = total_visitor_secs / 45
    inv["news"] = n_news
    # news CPU: 95% instance-cache hits, 5% cold collects
    cpu_ms_day += n_news * (0.95 * CPU["news_hit"] + 0.05 * CPU["news_cold"])

    inv_month = {k: v * 30 for k, v in inv.items()}
    total_inv_month = sum(inv_month.values())
    cpu_hours_month = cpu_ms_day * 30 / 3.6e6

    # fluid memory: avg in-flight requests → instances (concurrency 6, 1 GB)
    instance_hours = inflight_avg / 6 * 730
    mem_gbhrs = instance_hours * 1.0

    cpu_cost = cpu_hours_month * 0.184
    mem_cost = mem_gbhrs * 0.0152
    inv_cost = total_inv_month / 1e6 * 0.60
    usage = cpu_cost + mem_cost + inv_cost
    net = max(0.0, usage - 20.0)
    bill = 20.0 + net

    # firebase: evaluate = 3 reads + 2 writes per call; leaderboard cold N+1 ~ 210 reads
    fs_reads = (inv["evaluate"] * 3 * 30 + inv["leaderboard"] * 30 * (0.05 * 210 + 0.95 * 4))
    fs_writes = inv["evaluate"] * 2 * 30
    fs_cost = max(0, (fs_reads - 50_000 * 30) / 1e5 * 0.06) + max(0, (fs_writes - 20_000 * 30) / 1e5 * 0.18)
    rtdb_dl_gb = (mau / 1000) * 3.5  # listeners + chat + cold node reads ~3.5 GB per 1000 MAU/mo
    rtdb_cost = max(0, (rtdb_dl_gb * 1000 - 360 * 30) / 1000 * 1.0) if rtdb_dl_gb * 1000 > 360 * 30 else 0.0

    return {
        "mau": mau, "dau": dau,
        "inv_month": total_inv_month,
        "cpu_hours": cpu_hours_month,
        "mem_gbhrs": mem_gbhrs,
        "usage": usage, "net_after_credit": net, "vercel_bill": bill,
        "fs_reads_m": fs_reads / 1e6, "fs_writes_m": fs_writes / 1e6,
        "firebase_cost": fs_cost + rtdb_cost,
        "inv_breakdown": {k: round(v) for k, v in inv_month.items()},
    }

def _avg_inflight(inv, tab_minutes, logged_out_mins):
    """rough average in-flight requests over a day (peak/4 heuristic).
    duty cycle = poll interval / wall duration, wall ≈ 0.25 s per request."""
    wall = 0.25
    peak_tabs = 0.15 * 0  # placeholder — computed from dau below
    return None

# NOTE: simpler in-flight model: per tab, sum of poll duties:
#   evaluate 0.25/10=2.5% + snapshot 0.25/45=0.6% + leader 0.4% + payout 0.4% + news 0.6%
#   chart 0.25/2=12.5% per chart, quote 0.25/3=8.3%
# avg concurrent tabs = sum(tab_minutes)/ (24*60)  (uniform spread = optimistic-low)
# peak = avg × 4 (evening concentration). in-flight avg = avg_tabs × duty.

def avg_inflight_estimate(inv_month, tab_minutes_total, logged_out_mins):
    tabs_avg = tab_minutes_total / (24 * 60)      # average concurrent active tabs
    tabs_peak = tabs_avg * 4
    duty_signed = 0.025 + 0.006 + 0.004 + 0.004 + 0.006   # evaluate+snapshot+leader+payout+news
    duty_heavy_extra = 0.0                        # mixed into avg via chart/quote below
    # chart+quote contribution: from inv split — heavy-ish polls
    chart_share = inv_month.get("chart", 0)
    # rough: recompute duties from monthly counts / period / (30*86400 s)
    duty_chart = chart_share / (30 * 86400) * 2 * 0.25 if chart_share else 0
    quote_share = inv_month.get("quote", 0)
    duty_quote = quote_share / (30 * 86400) * 3 * 0.25 if quote_share else 0
    duty = duty_signed + duty_chart + duty_quote
    inflight_avg = tabs_avg * duty
    return inflight_avg

def _avg_inflight_removed():  # P172 note: in-flight is computed analytically in the main loop
    pass

print(f"{'MAU':>5} {'DAU':>5} {'inv/mo':>12} {'CPU h/mo':>9} {'GB-h/mo':>9} {'Vercel usage':>13} {'after $20cr':>12} {'Vercel bill':>12} {'Firebase':>9}")
results = {}
for mau in (500, 1000, 1500, 3000):
    dau = mau * 0.20
    r = month_for_mau(mau, inflight_avg=mau * 0.004 * 0.111)
    results[mau] = r
    print(f"{mau:>5} {dau:>5.0f} {r['inv_month']:>12,.0f} {r['cpu_hours']:>9.1f} {r['mem_gbhrs']:>9.0f} ${r['usage']:>12.2f} ${r['net_after_credit']:>11.2f} ${r['vercel_bill']:>11.2f} ${r['firebase_cost']:>8.2f}")

print()
for mau, r in results.items():
    print(f"--- {mau} MAU invocation mix: {json.dumps(r['inv_breakdown'])}")
    print(f"    Firestore: {r['fs_reads_m']:.1f}M reads / {r['fs_writes_m']:.1f}M writes per month")
