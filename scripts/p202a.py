#!/usr/bin/env python3
"""P202 part A — splash fix, vanquished knight terminal bg, mobile calendar
5-per-row, glass-bar match, Partner Banner Studio removal, garland component."""

import os, sys
ROOT = "/home/z/my-project"

def edit(path, pairs):
    p = f"{ROOT}/{path}"
    s = open(p, encoding="utf-8").read()
    for old, new in pairs:
        n = s.count(old)
        if n != 1:
            print(f"FAIL [{path}] anchor x{n}: {old[:110]!r}")
            sys.exit(1)
        s = s.replace(old, new)
    open(p, "w", encoding="utf-8").write(s)
    print(f"ok {path}")

# ---------- T1: splash — one fixed, dead-centered overlay, no pulse ----------
edit("client/src/App.tsx", [(
"""function LoadingScreen() {
  // Phase 34d: the splash entry chime was removed per user request
  return (
    <div className="min-h-screen flex items-center justify-center">
      {/* P191 R10 (owner) — the splash wordmark was overflowing phones; it
          is MUCH smaller now and never wider than the viewport */}
      <img src="/logo.png" alt="InspireTrade" draggable={false} className="h-6 max-w-[72vw] w-auto animate-pulse object-contain lg:h-16 lg:max-w-none" />
    </div>
  );
}""",
"""function LoadingScreen() {
  // Phase 34d: the splash entry chime was removed per user request
  // P202 (owner) — the logo enters in ONE place: a fixed full-viewport
  // overlay, dead-center, no pulse. A mid-session Suspense fallback used to
  // render in document flow (below the navbar), which read as the logo
  // "dropping" slightly lower just before the app appeared — impossible now,
  // the splash always covers the whole viewport from the exact center.
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center" style={{ background: "#09090c" }}>
      <img src="/logo.png" alt="InspireTrade" draggable={false} className="h-6 max-w-[72vw] w-auto object-contain lg:h-16 lg:max-w-none" />
    </div>
  );
}""")])

# ---------- T9: vanquished knight terminal background ----------
edit("client/src/components/terminal/PriceChart.tsx", [(
"""  "video:knight": "/videos/knight.mp4",""",
"""  "video:knight": "/videos/knight.mp4",
  // P202 — the VIP catalog SELLS the clip as id "video:vanquished-knight"
  // (shared/cosmetics.ts), but this map only knew "video:knight" — the
  // unknown id fell through to the legacy Rain remap and buyers saw rain
  // instead of the knight. Both ids now serve the same loop.
  "video:vanquished-knight": "/videos/knight.mp4",""")])

# ---------- T4a: phone month grid 6 → 5 per row ----------
edit("client/src/pages/Dashboard.tsx", [(
"""                  <div className="grid grid-cols-6 gap-1">""",
"""                  {/* P202 (owner) — 5 day-cells per row on the phone (was 6):
                      wider cells, amounts like +670 no longer truncate */}
                  <div className="grid grid-cols-5 gap-1">""")])

# ---------- T4b: the top glass pill now matches the bottom tab bar ----------
edit("client/src/components/layout/Navbar.tsx", [(
"""        className={cn("order-2 ms-auto flex shrink-0 items-center gap-0.5 rounded-full border border-white/[0.10] bg-white/[0.06] px-1 py-0.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.10),0_12px_32px_-14px_rgba(0,0,0,0.8)] backdrop-blur-[18px] backdrop-saturate-150 sm:gap-1 sm:p-1 lg:order-3")}""",
"""        {/* P202 (owner) — same glass recipe as the bottom tab bar: black/40
            fill, white/10 hairline, the same drop shadow and blur */}
        className={cn("order-2 ms-auto flex shrink-0 items-center gap-0.5 rounded-[26px] border border-white/10 bg-black/40 px-1 py-0.5 shadow-[0_12px_32px_-14px_rgba(0,0,0,0.75)] backdrop-blur-[18px] sm:gap-1 sm:p-1 lg:order-3")}""")])

# ---------- T3: Partner Banner Studio removed entirely ----------
edit("client/src/components/profile/PartnerSection.tsx", [
    ("""import { BANNER_TEMPLATES, BANNER_FORMATS, bannerFormatById, type BannerTemplate, type BannerFormat } from "@shared/partner-banner-styles";
import { renderPartnerBanner } from "@/lib/partner-banner";
""",
     ""),
    # PartnerDashboard: drop the studio card
    ("""          <PromoBannerCard data={data} onRefetch={onRefetch} />
""",
     "          {/* P202 (owner) — the Partner Banner Studio is removed entirely */}\n"),
])

s = open(f"{ROOT}/client/src/components/profile/PartnerSection.tsx", encoding="utf-8").read()
start = s.find("function StyleThumb({ id }: { id: BannerTemplate }) {")
end = s.find("function PromoEditor(")
assert start != -1 and end != -1 and start < end, "banner block markers"
s = s[:start] + "/* P202 (owner) — the Partner Banner Studio (PromoBannerCard + its style\n   thumbnails) is removed entirely: template/format picker, generation,\n   download, share and saved-banner rails are all gone. The partner\n   dashboard keeps its referral, promo-code and payout surfaces. */\n\n" + s[end:]
# the partner type import: drop the now-unused banner row type
s = s.replace("  type PartnerBannerRow, type PartnerChannel, type PartnerInfo,\n", "  type PartnerChannel, type PartnerInfo,\n")
open(f"{ROOT}/client/src/components/profile/PartnerSection.tsx", "w", encoding="utf-8").write(s)
print("ok PartnerSection banner block removed")

os.remove(f"{ROOT}/client/src/bannerharness.tsx")
print("ok bannerharness.tsx deleted")

# ---------- the garland component (T6/T8) ----------
GARLAND = '''/**
 * P202 — the NEW YEAR GARLAND: a drooping cable strung with twinkling
 * festive lights, rendered edge-to-edge via the caller's negative margins.
 * Pure CSS (no assets, no layout impact), pointer-events-none, and the
 * twinkle honors the global reduced-motion contract (it simply never runs).
 */
const BULB_COLORS = ["#ff5d5d", "#ffd166", "#4ade80", "#60a5fa", "#f472b6", "#22d3ee"];

export function NewYearGarland({ className, bulbs = 16 }: { className?: string; bulbs?: number }) {
  return (
    <div className={`ny-garland pointer-events-none select-none ${className ?? ""}`} aria-hidden>
      <div className="relative h-6 w-full">
        {/* the cable — two shallow arcs meeting mid-width */}
        <svg className="absolute inset-x-0 top-0.5 h-3 w-full" viewBox="0 0 1000 24" preserveAspectRatio="none">
          <path d="M0 2 Q 250 22 500 12 T 1000 2" fill="none" stroke="rgba(255,255,255,0.26)" strokeWidth="1.5" />
        </svg>
        <div className="absolute inset-x-5 top-2 flex items-start justify-between">
          {Array.from({ length: bulbs }, (_, i) => {
            const color = BULB_COLORS[i % BULB_COLORS.length];
            return (
              <span
                key={i}
                className="ny-bulb block h-2 w-2 rounded-full"
                style={{
                  background: color,
                  boxShadow: `0 0 8px 1px ${color}88`,
                  transform: `translateY(${i % 2 ? 3 : 0}px)`,
                  animation: `ny-twinkle 2.4s ease-in-out ${((i % 6) * 0.4).toFixed(1)}s infinite`,
                  opacity: 0.85,
                }}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}
'''
open(f"{ROOT}/client/src/components/landing/NewYearGarland.tsx", "w", encoding="utf-8").write(GARLAND)
print("ok NewYearGarland.tsx")

# ---------- garland keyframes + reduced-motion ----------
edit("client/src/index.css", [(
""".theme-dot-seamless { background: linear-gradient(135deg, #030c07 35%, #0f5132 65%, #1d8a55); }""",
"""/* P202 — New Year garland lights: a gentle twinkle, disabled for
   reduced-motion users like every other decorative animation. */
@keyframes ny-twinkle {
  0%, 100% { opacity: 0.35; }
  50% { opacity: 1; }
}
@media (prefers-reduced-motion: reduce) {
  .ny-garland .ny-bulb { animation: none !important; opacity: 0.9 !important; }
}

.theme-dot-seamless { background: linear-gradient(135deg, #030c07 35%, #0f5132 65%, #1d8a55); }""")])

print("PART A done")
