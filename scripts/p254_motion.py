#!/usr/bin/env python3
"""P254 — Agenciy-level motion: Lenis smooth scroll + spring scroll transforms +
layered hero ball motion + per-section entrance recipes + InspireTrade branding."""
import re, sys

P = "client/src/components/landing/AgenciyClone.tsx"
s = open(P).read()

def rep(old, new, n=1):
    global s
    c = s.count(old)
    assert c >= 1, "MISSING: " + old[:90]
    s = s.replace(old, new, n)
    return c

# ---------- 1. imports ----------
rep('import { motion, useInView, useScroll, useTransform } from "framer-motion";',
    'import { motion, useInView, useScroll, useTransform, useSpring, useMotionValue } from "framer-motion";\nimport Lenis from "lenis";\nimport "lenis/dist/lenis.css";')

# ---------- 2. logo asset ----------
rep("  logo: `${CD}/2yGgv71rVd2JrxiQF4KRcEulU.png`,", '  logo: "/logo.png",')

# ---------- 3. Reveal: spring physics + x/scale variants (reference catalog) ----------
rep("""function Reveal({ reduced, children, className = "", delay = 0, y = 24 }: { reduced: boolean; children: React.ReactNode; className?: string; delay?: number; y?: number }) {
  if (reduced) return <div className={className}>{children}</div>;
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-70px" }}
      transition={{ duration: 0.55, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}""",
"""/* Entrance reveal driven by spring physics (Framer's appear behaviour):
   critically-damped settle ~1s, optional x/scale variants per the reference
   catalog (headings rise 56-60px, card text rows y30+scale, hero right x-50). */
function Reveal({ reduced, children, className = "", delay = 0, y = 24, x = 0, scale = 1 }: { reduced: boolean; children: React.ReactNode; className?: string; delay?: number; y?: number; x?: number; scale?: number }) {
  if (reduced) return <div className={className}>{children}</div>;
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y, x, scale }}
      whileInView={{ opacity: 1, y: 0, x: 0, scale: 1 }}
      viewport={{ once: true, margin: "-70px" }}
      transition={{ type: "spring", stiffness: 60, damping: 17, mass: 1, delay }}
    >
      {children}
    </motion.div>
  );
}""")

# ---------- 4. ScrollScale: spring-smoothed scroll-linked card growth ----------
rep("""  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "start 0.5"] });
  const scale = useTransform(scrollYProgress, [0, 1], [0.9, 1]);""",
"""  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "start 0.5"] });
  const scaleRaw = useTransform(scrollYProgress, [0, 1], [0.9, 1]);
  const scale = useSpring(scaleRaw, { stiffness: 90, damping: 26, restDelta: 0.001 });""")

# ---------- 5. Hero: layered ball motion (scroll parallax spring + mouse + float) ----------
rep("""  const ref = useRef<HTMLDivElement>(null);
  const { scrollY } = useScroll();
  const ballY = useTransform(scrollY, [0, 500], [-10, 0]);""",
"""  const ref = useRef<HTMLDivElement>(null);
  const { scrollY } = useScroll();
  const ballYRaw = useTransform(scrollY, [0, 500], [-10, 0]);
  const ballY = useSpring(ballYRaw, { stiffness: 55, damping: 22, restDelta: 0.01 });
  /* mouse parallax on the chrome ball — reference-quality ambient response */
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const ballMX = useSpring(useTransform(mx, (v) => v * 18), { stiffness: 45, damping: 18 });
  const ballMY = useSpring(useTransform(my, (v) => v * 10), { stiffness: 45, damping: 18 });""")

rep("""    <section id="top" ref={ref} className="relative overflow-hidden pt-28 sm:pt-32">
      {/* reference: the chrome "3D Ball" backdrop (948x667, left ~14%, subtle
          -10px→0 parallax) with the dotted-wave pattern at the right edge */}
      <div className="pointer-events-none absolute inset-x-0 top-[clamp(110px,21vh,210px)] bottom-0 z-0 overflow-hidden">
        <motion.img
          src={IMG.heroWaves}
          alt=""
          aria-hidden
          draggable={false}
          style={reduced ? undefined : { y: ballY }}
          className="absolute left-1/2 top-0 h-[667px] w-[948px] max-w-none -translate-x-1/2 object-cover md:left-[14%] md:translate-x-0 md:w-[min(948px,70vw)] md:h-[min(667px,60vh)]"
        />
        <img src={IMG.dots} alt="" aria-hidden draggable={false}
          className="absolute right-[-4%] top-[10%] w-[min(460px,34vw)] opacity-80" />
      </div>""",
"""    <section
      id="top"
      ref={ref}
      onMouseMove={
        reduced
          ? undefined
          : (e) => {
              const r = e.currentTarget.getBoundingClientRect();
              mx.set((e.clientX - r.left) / r.width - 0.5);
              my.set((e.clientY - r.top) / r.height - 0.5);
            }
      }
      className="relative overflow-hidden pt-28 sm:pt-32"
    >
      {/* reference: the chrome "3D Ball" backdrop (948x667, left ~14%). Layered
          motion — scroll parallax (-10→0px, springed) → mouse parallax →
          infinite float (mirror loop, no visible reset) — plus the dotted-wave
          pattern drifting at the right edge */}
      <div className="pointer-events-none absolute inset-x-0 top-[clamp(110px,21vh,210px)] bottom-0 z-0 overflow-hidden">
        <motion.div
          className="absolute inset-x-0 top-0 mx-auto h-[667px] w-[948px] max-w-full md:inset-x-auto md:mx-0 md:left-[14%] md:h-[min(667px,60vh)] md:w-[min(948px,70vw)]"
          style={reduced ? undefined : { y: ballY }}
        >
          <motion.div className="h-full w-full" style={reduced ? undefined : { x: ballMX, y: ballMY }}>
            <motion.img
              src={IMG.heroWaves}
              alt=""
              aria-hidden
              draggable={false}
              animate={reduced ? undefined : { y: [0, -9, 0] }}
              transition={reduced ? undefined : { duration: 9.5, repeat: Infinity, ease: "easeInOut" }}
              className="h-full w-full object-cover"
            />
          </motion.div>
        </motion.div>
        <motion.img
          src={IMG.dots}
          alt=""
          aria-hidden
          draggable={false}
          animate={reduced ? undefined : { x: [0, -16, 0] }}
          transition={reduced ? undefined : { duration: 13, repeat: Infinity, ease: "easeInOut" }}
          className="absolute right-[-4%] top-[10%] w-[min(460px,34vw)] opacity-80"
        />
      </div>""")

# hero headline: spring appear (reference SSR: opacity 0, scale 0.9)
rep("""            transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
          >""",
"""            transition={{ type: "spring", stiffness: 55, damping: 16, delay: 0.05 }}
          >""")

# hero right column: slide in from left (reference "Right" = translateX(-50px))
rep("""          <Reveal reduced={reduced} delay={0.15} className="lg:pt-8">""",
"""          <Reveal reduced={reduced} delay={0.15} y={0} x={-50} className="lg:pt-8">""")

# ---------- 6. section header reveals: rise 56px like the reference headings ----------
s = s.replace("<Reveal reduced={reduced}>\n", "<Reveal reduced={reduced} y={56}>\n")

# ---------- 7. card grids: y30 + scale0.95, LTR stagger ----------
rep("""            <Reveal key={s.n} reduced={reduced} delay={(i % 2) * 0.08}>""",
"""            <Reveal key={s.n} reduced={reduced} delay={(i % 4) * 0.07} y={30} scale={0.95}>""")
rep("""            <Reveal key={p.n} reduced={reduced} delay={(i % 2) * 0.08}>""",
"""            <Reveal key={p.n} reduced={reduced} delay={(i % 4) * 0.07} y={30} scale={0.95}>""")
rep("""            <Reveal key={t.n} reduced={reduced} delay={(i % 2) * 0.08}>""",
"""            <Reveal key={t.n} reduced={reduced} delay={(i % 2) * 0.08} y={30} scale={0.95}>""")

# ---------- 8. project cards: image zoom-out reveal (scale 1.15→1) + staggered text rows ----------
rep("""                <div className={`overflow-hidden ${i === 0 ? "h-72 sm:h-96" : "h-64"}`}>
                  <img src={p.img} alt={p.t} loading="lazy" draggable={false}
                    className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.04]" />
                </div>
                <div className="p-7">
                  <div className="flex flex-wrap gap-2">
                    {p.tags.map((t) => (
                      <span key={t} className="rounded-full border border-white/12 px-3 py-1 text-xs text-[#bbbbbb]">{t}</span>
                    ))}
                  </div>
                  <div className="mt-4 grid gap-2 sm:grid-cols-2">
                    {p.badges.map(([l, d]) => <BadgeRow key={l + d} label={l} date={d} />)}
                  </div>
                  <p className="mt-4 text-sm text-[#999999]">{p.d}</p>
                  <h3 className="mt-1 text-2xl font-medium text-white">{p.t}</h3>
                </div>""",
"""                <div className={`overflow-hidden ${i === 0 ? "h-72 sm:h-96" : "h-64"}`}>
                  {/* reference "Cover Image": starts scale(1.15), settles to 1 */}
                  <motion.div
                    className="h-full w-full"
                    initial={reduced ? undefined : { scale: 1.15 }}
                    whileInView={{ scale: 1 }}
                    viewport={{ once: true, margin: "-80px" }}
                    transition={{ type: "spring", stiffness: 50, damping: 18 }}
                  >
                    <img src={p.img} alt={p.t} loading="lazy" draggable={false}
                      className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.04]" />
                  </motion.div>
                </div>
                <div className="p-7">
                  <motion.div
                    className="flex flex-wrap gap-2"
                    initial={reduced ? undefined : { opacity: 0, y: 30, scale: 0.95 }}
                    whileInView={{ opacity: 1, y: 0, scale: 1 }}
                    viewport={{ once: true, margin: "-60px" }}
                    transition={{ type: "spring", stiffness: 70, damping: 16, delay: 0.08 }}
                  >
                    {p.tags.map((t) => (
                      <span key={t} className="rounded-full border border-white/12 px-3 py-1 text-xs text-[#bbbbbb]">{t}</span>
                    ))}
                  </motion.div>
                  <motion.div
                    className="mt-4 grid gap-2 sm:grid-cols-2"
                    initial={reduced ? undefined : { opacity: 0, y: 30, scale: 0.95 }}
                    whileInView={{ opacity: 1, y: 0, scale: 1 }}
                    viewport={{ once: true, margin: "-60px" }}
                    transition={{ type: "spring", stiffness: 70, damping: 16, delay: 0.16 }}
                  >
                    {p.badges.map(([l, d]) => <BadgeRow key={l + d} label={l} date={d} />)}
                  </motion.div>
                  <motion.div
                    className="mt-4"
                    initial={reduced ? undefined : { opacity: 0, y: 30, scale: 0.95 }}
                    whileInView={{ opacity: 1, y: 0, scale: 1 }}
                    viewport={{ once: true, margin: "-60px" }}
                    transition={{ type: "spring", stiffness: 70, damping: 16, delay: 0.24 }}
                  >
                    <p className="text-sm text-[#999999]">{p.d}</p>
                    <h3 className="mt-1 text-2xl font-medium text-white">{p.t}</h3>
                  </motion.div>
                </div>""")

# ---------- 9. About: watermark scroll parallax + line scaleX reveal + InspireTrade ----------
rep("""function About({ reduced }: { reduced: boolean }) {
  return (
    <section id="about" className="scroll-mt-24 py-20 sm:py-28">""",
"""function About({ reduced }: { reduced: boolean }) {
  const wmRef = useRef<HTMLElement>(null);
  const { scrollYProgress: wmProg } = useScroll({ target: wmRef, offset: ["start end", "end start"] });
  const wmYRaw = useTransform(wmProg, [0, 1], [46, -46]);
  const wmY = useSpring(wmYRaw, { stiffness: 55, damping: 24, restDelta: 0.01 });
  return (
    <section id="about" ref={wmRef} className="scroll-mt-24 py-20 sm:py-28">""")
rep("""          <span aria-hidden className="pointer-events-none absolute left-1/2 top-0 -translate-x-1/2 select-none whitespace-nowrap font-serif italic leading-none text-white/[0.05]" style={{ fontWeight: 400, fontSize: "clamp(7rem,20vw,17rem)" }}>
            agenciy
          </span>""",
"""          <span aria-hidden className="pointer-events-none absolute left-1/2 top-0 -translate-x-1/2 select-none whitespace-nowrap font-serif italic leading-none text-white/[0.05]" style={{ fontWeight: 400, fontSize: "clamp(4.5rem,14vw,12rem)" }}>
            <motion.span className="inline-block" style={reduced ? undefined : { y: wmY }}>
              InspireTrade
            </motion.span>
          </span>""")
rep("""              <div className="mt-3 h-px w-full bg-white/10" />""",
"""              <motion.div
                className="mt-3 h-px w-full origin-left bg-white/10"
                initial={reduced ? undefined : { scaleX: 0 }}
                whileInView={{ scaleX: 1 }}
                viewport={{ once: true }}
                transition={{ type: "spring", stiffness: 60, damping: 20, delay: 0.15 }}
              />""")
rep("""            <Reveal key={s.label} reduced={reduced} delay={i * 0.08}>""",
"""            <Reveal key={s.label} reduced={reduced} delay={i * 0.08} y={40}>""")

# ---------- 10. branding: quotes, email, copyright, aria ----------
s = s.replace("Agenciy felt like an extension of our team.", "InspireTrade felt like an extension of our team.")
s = s.replace("We came to Agenciy with a rough idea,", "We came to InspireTrade with a rough idea,")
s = s.replace("info@agenciy.agency", "info@inspiretrade.app")
s = s.replace("© 2025 Agenciy. All Right Reserved", "© 2025 InspireTrade. All Right Reserved")
rep('aria-label="agenciy home"', 'aria-label="InspireTrade home"')
rep('<img src={IMG.logo} alt="logo" className="h-8 w-auto" draggable={false} />',
    '<img src={IMG.logo} alt="InspireTrade" className="h-6 w-auto sm:h-7" draggable={false} />')

# footer logo
rep("""      <div className="relative mx-auto max-w-[1200px] px-6 py-14">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-4">""",
"""      <div className="relative mx-auto max-w-[1200px] px-6 py-14">
        <img src={IMG.logo} alt="InspireTrade" className="h-5 w-auto opacity-90" draggable={false} />
        <div className="mt-10 grid gap-10 sm:grid-cols-2 lg:grid-cols-4">""")

# ---------- 11. Lenis smooth scroll in the clone root ----------
rep("""export default function AgenciyClone({ reduced, onLogin, onSignup }: Props) {
  return (""",
"""export default function AgenciyClone({ reduced, onLogin, onSignup }: Props) {
  /* Lenis inertial scrolling — the premium glide the reference is known for.
     Component-scoped: mounted only on the clone homepage, native scroll
     elsewhere. Disabled for prefers-reduced-motion users. */
  useEffect(() => {
    if (reduced) return;
    const lenis = new Lenis({ lerp: 0.1, smoothWheel: true });
    let raf = 0;
    const loop = (time: number) => { lenis.raf(time); raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement).closest?.('a[href^="#"]') as HTMLAnchorElement | null;
      if (!a) return;
      const id = a.getAttribute("href") || "";
      if (id.length < 2) return;
      const el = document.querySelector(id);
      if (el) {
        e.preventDefault();
        lenis.scrollTo(el as HTMLElement, { offset: -80, duration: 1.4 });
      }
    };
    document.addEventListener("click", onClick);
    return () => {
      cancelAnimationFrame(raf);
      lenis.destroy();
      document.removeEventListener("click", onClick);
    };
  }, [reduced]);

  return (""")

open(P, "w").write(s)

# sanity: no conflict markers, no leftover "agenciy" brand text
assert "<<<<<<<" not in s and ">>>>>>>" not in s
left = [l for l in s.splitlines() if re.search(r"\bagenciy\b", l) and "REFERENCE" not in l and "agenciy.framer" not in l and "//" not in l[:3]]
print("edits OK; leftover brand lines:", left)
