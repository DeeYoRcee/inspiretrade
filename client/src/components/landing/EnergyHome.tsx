import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { createFibreRenderer } from './energy-fibres-gl';
import { clamp, follow, sampleStory, SCROLL_FACTOR, STORY_UNITS, storyScroll, storyTime } from './energy-story';
import './energy-home.css';
import { Magnetic } from './Magnetic';

type Props = { reduced: boolean; onLogin: () => void; onSignup: () => void; overlayOpen?: boolean };
let introComplete = false;
const GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

function Logo() {
  return <img className="energy-wordmark" src="/images/landing/inspiretrade-wordmark.png" width="1000" height="97" alt="InspireTrade" />;
}
function Ring() { return <span className="energy-ring" aria-hidden="true" />; }
function Eyebrow({ children }: { children: string }) { return <p className="energy-eyebrow"><Ring />{children}</p>; }
function Scramble({ text, line = 0 }: { text: string; line?: number }) {
  return <span className="energy-scramble" data-copy={text} data-line={line} aria-label={text}><span aria-hidden="true">{text}</span></span>;
}

const LandingGiveaway = lazy(() => import('./LandingGiveaway'));
const GiveawayBanner = lazy(() => import('./GiveawayBanner'));

export default function EnergyHome({ reduced, onLogin, onSignup, overlayOpen = false }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [fallback, setFallback] = useState(false);
  const [featuresOpen, setFeaturesOpen] = useState(false);
  const scrollToTime = (tau: number) => {
    setFeaturesOpen(false);
    window.scrollTo({ top: storyScroll(tau) * SCROLL_FACTOR * window.innerHeight, behavior: reduced ? 'instant' : 'smooth' });
  };

  useEffect(() => {
    const root = rootRef.current, canvas = canvasRef.current;
    if (!root || !canvas) return;
    let renderer = createFibreRenderer(canvas);
    setFallback(!renderer);
    const trackEl = root.querySelector<HTMLElement>('#energy-track')!;
    const hero = root.querySelector<HTMLElement>('[data-moment="hero"]')!;
    const platform = root.querySelector<HTMLElement>('[data-moment="platform"]')!;
    const solution = root.querySelector<HTMLElement>('[data-moment="solution"]')!;
    const dashboard = root.querySelector<HTMLElement>('[data-moment="dashboard"]')!;
    const nav = root.querySelector<HTMLElement>('.energy-nav')!;
    const hint = root.querySelector<HTMLElement>('.energy-scroll-hint')!;
    const banner = root.querySelector<HTMLElement>('.energy-giveaway-banner-host')!;
    const progress = root.querySelector<HTMLElement>('.energy-progress-line')!;
    const allText = [hero, platform, solution].map(el => Array.from(el.querySelectorAll<HTMLElement>('[data-copy]')));
    let height = window.innerHeight;
    let target = clamp(window.scrollY / (SCROLL_FACTOR * height), 0, STORY_UNITS);
    let smooth = target;
    let frame = 0;
    let last = performance.now();
    let seconds = reduced || introComplete ? 4 : 0;
    let restoreFrame = false;
    const updateScroll = () => { target = clamp(window.scrollY / (SCROLL_FACTOR * height), 0, STORY_UNITS); };
    const resize = () => {
      height = window.innerHeight;
      const portrait = window.innerWidth <= 820 || window.innerWidth < height;
      root.style.setProperty('--u', `${portrait ? window.innerWidth / 430 : Math.min(window.innerWidth / 1440, height / 900)}px`);
      trackEl.style.height = `${STORY_UNITS * SCROLL_FACTOR * height + height}px`;
      renderer?.resize(); updateScroll();
    };
    const moment = (el: HTMLElement, opacity: number, y: number, rotate = 0) => {
      el.style.opacity = `${clamp(opacity)}`;
      el.style.transform = `perspective(${Math.min(window.innerWidth / 1440, height / 900) * 1400}px) translate3d(0,${y}px,0) rotateX(${rotate}deg)`;
      const hidden = opacity < .03 || overlayOpen;
      el.inert = hidden;
      el.setAttribute('aria-hidden', String(hidden));
      el.style.visibility = hidden ? 'hidden' : 'visible';
    };
    const scramble = (els: HTMLElement[], amount: number) => {
      for (const el of els) {
        const copy = el.dataset.copy!;
        const delay = Number(el.dataset.line) * .27;
        const count = reduced ? copy.length : Math.floor(Math.max(0, amount - delay) / .028);
        const phase = Math.floor(seconds * 22);
        const value = [...copy].map((c, i) => c === ' ' || i < count ? c : GLYPHS[(i * 17 + phase * 7) % GLYPHS.length]).join('');
        const span = el.firstElementChild as HTMLElement;
        if (span.textContent !== value) span.textContent = value;
        // Per-glyph resolution uses a two-colour text gradient without DOM churn.
        const resolved = clamp(count / Math.max(1, copy.length)) * 100;
        span.style.backgroundImage = `linear-gradient(90deg,#f5f4f7 ${resolved}%,rgba(245,244,247,.45) ${resolved}%)`;
      }
    };
    const tick = (now: number) => {
      if (document.hidden) return;
      const dt = Math.min(64, Math.max(0, now - last)); last = now;
      if (!overlayOpen) seconds += dt / 1000;
      if (seconds >= 3) introComplete = true;
      smooth = follow(smooth, target, dt, reduced);
      if (Math.abs(smooth - target) < .0001) smooth = target;
      const tau = storyTime(smooth);
      const s = sampleStory(tau, seconds, reduced);
      nav.style.opacity = reduced ? '1' : `${clamp((seconds - .067) / .063)}`;
      const heroAlpha = (reduced ? 1 : clamp((seconds - .13) / .3)) * (1 - s.heroExit);
      moment(hero, heroAlpha, -s.heroExit * height * .75);
      moment(platform, s.platformIn * (1 - s.platformOut), -s.platformOut * height * .65);
      moment(solution, s.solutionIn * (1 - s.solutionOut), -s.solutionOut * height * .65);
      moment(dashboard, s.dashboard, (1 - s.dashboard) * height * .62, (1 - s.dashboard) * 48);
      // Prevent the dashboard from intercepting chapter buttons mid-rise.
      dashboard.style.pointerEvents = s.dashboard > .92 && !overlayOpen ? 'auto' : 'none';
      hero.style.setProperty('--copy-opacity', `${reduced ? 1 : clamp((seconds - .97) / .33)}`);
      hero.style.setProperty('--start-reveal', `${100 * (1 - (reduced ? 1 : 1 - (1 - clamp((seconds - .83) / .3)) ** 3))}%`);
      hero.style.setProperty('--demo-opacity', `${reduced ? 1 : clamp((seconds - 1.17) / .13)}`);
      banner.style.opacity = `${1 - s.heroExit}`;
      banner.style.visibility = s.heroExit > .97 || overlayOpen ? 'hidden' : 'visible';
      banner.inert = s.heroExit > .97 || overlayOpen;
      hint.style.opacity = `${(1 - s.heroExit) * (reduced ? 1 : clamp(seconds - 2))}`;
      progress.style.transform = `scaleX(${smooth / STORY_UNITS})`;
      scramble(allText[0], seconds - .13);
      if (s.platformIn > 0) scramble(allText[1], Math.max(0, tau - 4.8) * 1.6);
      if (s.solutionIn > 0) scramble(allText[2], Math.max(0, tau - 14) * 2.2);
      renderer?.draw(tau, seconds, reduced);
      if (!reduced || Math.abs(target - smooth) > .0001 || restoreFrame) {
        restoreFrame = false; frame = requestAnimationFrame(tick);
      }
    };
    const requestDraw = () => {
      updateScroll();
      if (reduced) { cancelAnimationFrame(frame); frame = requestAnimationFrame(tick); }
    };
    const visibility = () => {
      cancelAnimationFrame(frame);
      if (!document.hidden) { last = performance.now(); restoreFrame = true; frame = requestAnimationFrame(tick); }
    };
    const contextLost = (e: Event) => { e.preventDefault(); setFallback(true); };
    const contextRestored = () => {
      renderer?.dispose(); renderer = createFibreRenderer(canvas); setFallback(!renderer);
      restoreFrame = true; cancelAnimationFrame(frame); frame = requestAnimationFrame(tick);
    };
    const onResize = () => { resize(); if (reduced) { cancelAnimationFrame(frame); frame = requestAnimationFrame(tick); } };
    resize(); frame = requestAnimationFrame(tick);
    window.addEventListener('scroll', requestDraw, { passive: true });
    window.addEventListener('resize', onResize);
    document.addEventListener('visibilitychange', visibility);
    canvas.addEventListener('webglcontextlost', contextLost); canvas.addEventListener('webglcontextrestored', contextRestored);
    return () => {
      cancelAnimationFrame(frame); renderer?.dispose();
      window.removeEventListener('scroll', requestDraw); window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', visibility);
      canvas.removeEventListener('webglcontextlost', contextLost); canvas.removeEventListener('webglcontextrestored', contextRestored);
    };
  }, [reduced, overlayOpen]);

  return <div ref={rootRef} className={`energy-home${reduced ? ' energy-reduced' : ''}`} data-renderer={fallback ? 'fallback' : 'webgl2'}>
    <div id="energy-track" aria-hidden="true" />
    <div className="energy-stage" {...(overlayOpen ? { inert: '' } : {}) as Record<string, string>} aria-hidden={overlayOpen || undefined}>
      <canvas ref={canvasRef} className="energy-canvas" aria-hidden="true" />
      <header className="energy-nav">
        <a href="#energy-hero" onClick={e => { e.preventDefault(); scrollToTime(3.2); }} aria-label="InspireTrade home"><Logo /></a>
        <nav className="energy-nav-links" aria-label="Energy platform navigation">
          <button type="button" onClick={() => scrollToTime(5.7)}>About</button>
          <div className="energy-features-wrap"><button type="button" aria-expanded={featuresOpen} aria-controls="energy-features" onClick={() => setFeaturesOpen(!featuresOpen)}>Ecosystem</button>
            {featuresOpen && <div className="energy-features-menu" id="energy-features" onKeyDown={e => { if (e.key === 'Escape') { setFeaturesOpen(false); (rootRef.current?.querySelector('[aria-controls="energy-features"]') as HTMLButtonElement)?.focus(); } }}><button type="button" onClick={() => scrollToTime(5.7)}>Generation & storage</button><button type="button" onClick={() => scrollToTime(14.7)}>Intelligent routing</button><button type="button" onClick={() => scrollToTime(22.6)}>Dashboard preview</button></div>}
          </div>
          <button type="button" onClick={() => scrollToTime(14.7)}>Solutions</button>
          <button type="button" onClick={() => scrollToTime(22.6)}>Giveaway</button><button type="button" onClick={() => scrollToTime(22.6)}>Dashboard</button>
        </nav>
        <div className="energy-nav-auth"><Magnetic className="energy-magnetic"><button type="button" className="energy-nav-login" onClick={onLogin}>Login</button></Magnetic><Magnetic className="energy-magnetic"><button type="button" className="energy-nav-cta" onClick={onSignup}>Get started <span aria-hidden="true">↗</span></button></Magnetic></div>
      </header>
      <main>
        <section id="energy-hero" className="energy-moment energy-hero" data-moment="hero" aria-label="Trading ecosystem">
          <Eyebrow>TRADING ECOSYSTEM</Eyebrow>
          <h1><Scramble text="Everything about trading" /><Scramble text="all in one place" line={1} /></h1>
          <p className="energy-description">Your complete trading ecosystem. Trade global markets, unlock funded opportunities, track your progress and turn your trading potential into performance.</p>
          <div className="energy-hero-buttons"><Magnetic className="energy-magnetic"><button type="button" className="energy-primary" onClick={onSignup}>Get started</button></Magnetic><Magnetic className="energy-magnetic"><button type="button" className="energy-secondary" onClick={() => scrollToTime(5.7)}>Explore site</button></Magnetic></div>
        </section>
        <section className="energy-moment energy-platform" data-moment="platform" aria-hidden="true" aria-label="About the platform">
          <Eyebrow>ABOUT THE PLATFORM</Eyebrow>
          <h2><Scramble text="Everything you need to" /><Scramble text="trade, grow and get funded." line={1} /></h2>
          <p className="energy-description">We bring trading tools, funded opportunities, performance tracking and trader rewards together in one powerful ecosystem — giving you everything you need to focus on what matters: becoming a better trader.</p>
        </section>
        <section className="energy-moment energy-solution" data-moment="solution" aria-hidden="true" aria-label="The solution"><Eyebrow>THE SOLUTION</Eyebrow><h2><Scramble text="Trade smarter. Grow stronger." /><Scramble text="Go further." line={1} /></h2><p className="energy-description">One connected ecosystem that removes barriers between market access, funded trading and continuous improvement.</p></section>
        <section className="energy-dashboard-moment" data-moment="dashboard" aria-hidden="true"><Suspense fallback={<p role="status">Loading giveaway…</p>}><LandingGiveaway onLogin={onLogin} /></Suspense></section>
      </main>
      <div className="energy-giveaway-banner-host"><Suspense fallback={null}><GiveawayBanner onOpen={() => scrollToTime(22.6)} /></Suspense></div>
      <div className="energy-scroll-hint"><span className="energy-scroll-mouse" aria-hidden="true"><i /></span>Scroll to explore<span className="energy-hint-line" aria-hidden="true" /></div>
      <div className="energy-bottom"><div><button type="button" onClick={() => scrollToTime(3.2)}>01</button><button type="button" onClick={() => scrollToTime(5.7)}>02</button><button type="button" onClick={() => scrollToTime(14.7)}>03</button><button type="button" onClick={() => scrollToTime(22.6)}>04</button></div><button type="button" onClick={onLogin}>InspireTrade login ↗</button></div>
      <div className="energy-progress" aria-hidden="true"><div className="energy-progress-line" /></div>
      {fallback && <span className="energy-fallback-note" role="status">Animation unavailable — scroll to explore the platform.</span>}
    </div>
  </div>;
}
