#!/usr/bin/env python3
"""P251 §1 — AuthPage surgery: remove the globe, center the hero (video reference),
replace the below-hero body with VideoSections (scroll story). Line-index based."""
import re, sys

P = "client/src/pages/AuthPage.tsx"
src = open(P).read()
lines = src.split("\n")

def find(pred, start=0):
    for i in range(start, len(lines)):
        if pred(lines[i]):
            return i
    raise SystemExit("MARKER NOT FOUND: step " + str(start))

# ---------- 1) imports: drop HeroGlobe + useScroll/useTransform ----------
i = find(lambda l: 'import HeroGlobe from "@/components/landing/HeroGlobe";' in l)
lines[i] = 'import { VideoSections } from "@/components/landing/VideoSections";'
i = find(lambda l: 'import { motion, AnimatePresence, useReducedMotion, useScroll, useTransform } from "framer-motion";' in l)
lines[i] = 'import { motion, AnimatePresence, useReducedMotion } from "framer-motion";'

# ---------- 2) drop globe transforms ----------
i = find(lambda l: "const { scrollY } = useScroll();" in l)
j = find(lambda l: "globeLift = useTransform" in l, i)
del lines[i:j + 1]

# ---------- 3) drop ecosystemGrid def ----------
i = find(lambda l: "const ecosystemGrid = (" in l)
j = find(lambda l: l == "  );", i + 2)  # def closes at the first 2-space ");"
while j + 1 < len(lines) and lines[j + 1].strip() == "":
    del lines[j + 1]
    j += 0
del lines[i:j + 1]

# ---------- 4) grid: closed = single full-width column ----------
i = find(lambda l: 'md:grid-cols-[1.08fr_0.92fr]' in l)
lines[i] = lines[i].replace(
    '${authOpen ? "md:grid-cols-[1.15fr_1fr]" : "md:grid-cols-[1.08fr_0.92fr]"}',
    '${authOpen ? "md:grid-cols-[1.15fr_1fr]" : "md:grid-cols-1"}')

# ---------- 5) hero column: center it (video reference) ----------
i = find(lambda l: 'className="relative hidden min-h-dvh flex-col justify-center px-6 py-16 pt-[104px] md:flex lg:px-10 xl:px-16"' in l)
lines[i] = '        className="relative hidden min-h-dvh flex-col items-center justify-center px-6 py-16 pt-[104px] text-center md:flex lg:px-10 xl:px-16"'

# 5b) hero inner: remove the mid-page logo row
i = find(lambda l: '<div className="mb-10 flex items-center gap-3">' in l)
j = find(lambda l: "</div>" in l, i + 1)
del lines[i:j + 1]

# 5c) hero inner: remove payout counter + ecosystemGrid + small text
i = find(lambda l: "P148 — LIVE PAYOUT COUNTER" in l)
k = find(lambda l: "one serious platform." in l, i)
# block ends with "          </p>" after that text line
j = find(lambda l: l.strip() == "</p>", k)
del lines[i:j + 1]

# 5d) center the strip + CTA row (add justify-center)
i = find(lambda l: 'className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px] text-white/55"' in l)
lines[i] = '      <div className="mt-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[11px] text-white/55">'
i = find(lambda l: 'className="mt-7 flex flex-wrap items-center gap-3"' in l)
lines[i] = '      <div className="mt-7 flex flex-wrap items-center justify-center gap-3">'

# 5e) motion.div glide wrapper: flex-col centering
i = find(lambda l: 'className="relative z-10 transition-transform duration-200 ease-out will-change-transform"' in l)
lines[i] = '          className="relative z-10 flex flex-col items-center text-center transition-transform duration-200 ease-out will-change-transform"'

# ---------- 6) else branch (globe column) -> compact mobile hero ----------
i = find(lambda l: l == "      ) : (", find(lambda l: "{authOpen ? (" in l))  # exact 6-space indent = the ternary else
j = find(lambda l: "P78 — compact landing body" in l, i)  # comment AFTER the else block
# the else content spans (i+1 .. j-1); its last line is "      )}"
block = """        <div className="relative flex min-h-dvh flex-col items-center justify-center px-5 pt-24 text-center md:hidden">
          {/* P251 §1 (owner, video reference) — mobile entry: centered headline,
              feature strip, hero CTAs and the live payout counter — the 3D
              globe is gone from the landing entirely */}
          <h2 className="font-display text-4xl font-light leading-[1.12] tracking-tight text-foreground">
            Everything About Trading.
            <span className="block bg-gradient-to-r from-white via-[#86efac] to-[#34d97b] bg-clip-text text-transparent drop-shadow-[0_0_18px_rgba(74,222,128,0.25)]">All in One Place.</span>
          </h2>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[11px] text-white/55">
            {[["No time limit prop firm", Trophy], ["Fast payouts", Zap], ["Real performance", ShieldCheck], ["Unique programs", GraduationCap]].map(([t, Icon]: any, n: number) => (
              <span key={n} className="inline-flex items-center gap-1.5">
                <Icon className="h-3.5 w-3.5 text-[#4ade80]/80" aria-hidden />
                {t as string}
              </span>
            ))}
          </div>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Button size="lg" className="group rounded-full bg-white px-6 font-semibold text-black shadow-[0_6px_20px_-8px_rgba(255,255,255,0.4)] transition-transform hover:scale-[1.02]" onClick={() => gotoMode("signup")}>
              Start Trading
              <span aria-hidden className="ml-1 inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#4ade80] text-black transition-transform group-hover:rotate-45">
                <MoveUpRight className="h-3 w-3" strokeWidth={2.5} />
              </span>
            </Button>
            <Button size="lg" variant="ghost" className="rounded-full border border-white/25 bg-transparent px-6 backdrop-blur-md hover:border-primary/40 hover:text-primary" onClick={scrollToPlatform}>
              Explore Platform
            </Button>
          </div>
          <div className="p243-dotgrid mt-8 w-full max-w-sm">
            <PayoutCounter variant="compact" />
          </div>
        </div>
      )}"""
lines[i:j] = block.split("\n")

# ---------- 7) landing body -> VideoSections (keep JSON-LD + FAQ) ----------
i = find(lambda l: "02 — ENTER THE PLATFORM (P238 Explore Platform target)" in l, 0)
j = find(lambda l: "4. FAQ — compact accordion near the footer" in l, i)
lines[i:j] = """          {/* P251 §1 (owner, video reference) — the below-hero scroll story:
              how-it-works → programs → who-we-are → marquee CTA. The Explore
              Platform buttons smooth-scroll to this story's first section. */}
          <div id="platform-overview" className="scroll-mt-24">
            <VideoSections reduced={reduced} onCta={() => gotoMode("signup")} />
          </div>

          """.split("\n")

open(P, "w").write("\n".join(lines))
print("surgery OK —", len(lines), "lines")
