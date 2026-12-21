#!/usr/bin/env python3
"""P202 part A2 — Navbar glass pill match + PartnerSection studio removal +
garland component + keyframes (App/PriceChart/Dashboard already applied)."""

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

# ---------- T4b: top glass pill matches the bottom tab bar ----------
edit("client/src/components/layout/Navbar.tsx", [(
'''rounded-full border border-white/[0.10] bg-white/[0.06] px-1 py-0.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.10),0_12px_32px_-14px_rgba(0,0,0,0.8)] backdrop-blur-[18px] backdrop-saturate-150 sm:gap-1 sm:p-1 lg:order-3"''',
'''rounded-[26px] border border-white/10 bg-black/40 px-1 py-0.5 shadow-[0_12px_32px_-14px_rgba(0,0,0,0.75)] backdrop-blur-[18px] sm:gap-1 sm:p-1 lg:order-3"''')])

# ---------- T3: Partner Banner Studio removed entirely ----------
edit("client/src/components/profile/PartnerSection.tsx", [
    ("""import { BANNER_TEMPLATES, BANNER_FORMATS, bannerFormatById, type BannerTemplate, type BannerFormat } from "@shared/partner-banner-styles";
import { renderPartnerBanner } from "@/lib/partner-banner";
""",
     ""),
    ("""          <PromoBannerCard data={data} onRefetch={onRefetch} />
""",
     "          {/* P202 (owner) — the Partner Banner Studio is removed entirely */}\n"),
])

s = open(f"{ROOT}/client/src/components/profile/PartnerSection.tsx", encoding="utf-8").read()
start = s.find("function StyleThumb({ id }: { id: BannerTemplate }) {")
end = s.find("function PromoEditor(")
assert start != -1 and end != -1 and start < end, "banner block markers"
s = s[:start] + "/* P202 (owner) — the Partner Banner Studio (PromoBannerCard + its style\n   thumbnails) is removed entirely: template/format picker, generation,\n   download, share and saved-banner rails are all gone. The partner\n   dashboard keeps its referral, promo-code and payout surfaces. */\n\n" + s[end:]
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

print("PART A2 done")
