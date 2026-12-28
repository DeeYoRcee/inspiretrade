import { useEffect, useId, useRef, useState } from 'react';
import { createFibreRenderer } from './energy-fibres-gl';
import { clamp, follow, sampleStory, SCROLL_FACTOR, STORY_UNITS, storyScroll, storyTime } from './energy-story';
import './energy-home.css';

type Props = { reduced: boolean; onLogin: () => void; onSignup: () => void; overlayOpen?: boolean };
let introComplete = false;
const GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

function Logo() {
  const gradient = useId();
  return <span className="energy-logo"><svg width="30" height="29" viewBox="0 0 30 29" fill="none" aria-hidden="true"><defs><linearGradient id={gradient} x1="0" y1="0" x2="30" y2="29" gradientUnits="userSpaceOnUse"><stop stopColor="#f4d898" /><stop offset="1" stopColor="#c8913f" /></linearGradient></defs><path d="m0 25 8-21h5L5 25H0Zm9 0 8-21h5l-8 21H9Zm9 0 8-21h4l-8 21h-4Z" fill={`url(#${gradient})`} /></svg><span>Ambrel Grid</span></span>;
}
function Ring() { return <span className="energy-ring" aria-hidden="true" />; }
function Eyebrow({ children }: { children: string }) { return <p className="energy-eyebrow"><Ring />{children}</p>; }
function Scramble({ text, line = 0 }: { text: string; line?: number }) {
  return <span className="energy-scramble" data-copy={text} data-line={line} aria-label={text}><span aria-hidden="true">{text}</span></span>;
}

function EnergyIcon({ kind }: { kind: string }) {
  const paths: Record<string, string> = {
    grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    generation: 'M13 2 5 13h6l-1 9 9-13h-6l0-7Z',
    storage: 'M4 5h16v14H4zM4 10h16M4 14h16',
    transmission: 'M3 12h5l3-7 3 14 3-7h4',
    settings: 'M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1m8.6 8.6 2.1 2.1m0-12.8-2.1 2.1m-8.6 8.6-2.1 2.1M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z',
    wind: 'M12 9v13M12 9 5 5l4-3 3 7Zm0 0 8-4 1 5-9-1Zm0 0 1 9-5-2 4-7Z',
    solar: 'M4 4h16l2 12H2L4 4Zm4 0L6 16M16 4l2 12M3 10h18M12 16v5M7 21h10',
    hydro: 'M12 2C10 6 5 10 5 15a7 7 0 0 0 14 0c0-5-5-9-7-13ZM8 16c0 2 1 3 3 3',
    battery: 'M8 2h8v3H8zM6 5h12v17H6zM9 10h6M12 7v6M9 17h6',
  };
  return <svg className="energy-icon" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[kind] || paths.grid} /></svg>;
}

function Dashboard({ onSignup, onLogin }: Pick<Props, 'onSignup' | 'onLogin'>) {
  return <div className="energy-dashboard" aria-label="Illustrative Ambrel Grid dashboard">
    <aside className="energy-sidebar">
      <Logo />
      <p className="energy-side-label">WORKSPACE</p>
      <span className="energy-side-active"><EnergyIcon kind="grid" />Dashboard</span>
      <button type="button" onClick={onSignup}><EnergyIcon kind="generation" />Generation</button>
      <button type="button" onClick={onSignup}><EnergyIcon kind="storage" />Storage</button>
      <button type="button" onClick={onSignup}><EnergyIcon kind="transmission" />Transmission</button>
      <button type="button" onClick={onLogin}><EnergyIcon kind="settings" />Settings</button>
      <div className="energy-sidebar-bottom"><i />All systems operational<span>Illustrative demo data</span></div>
    </aside>
    <div className="energy-dash-main">
      <div className="energy-dash-header"><div><p>WORKSPACE / OVERVIEW</p><h3>Dashboard</h3></div><span className="energy-status"><i />Operations</span><button type="button" className="energy-avatar" onClick={onLogin} aria-label="Open account">AG</button></div>
      <div className="energy-kpis">
        {[["Total Output", "19,270", "MWh", "97%"], ["Stored", "284", "MWh", "+12.4%"], ["Peak Load", "1,140", "MW", "+8.2%"], ["Credits", "12.45K", "", "+4.6%"]].map(([title, value, unit, change]) => <div className="energy-kpi" key={title}><p>{title}<span aria-hidden="true">↗</span></p><strong>{value}<small>{unit}</small></strong><span className="energy-kpi-chip">{change}</span></div>)}
      </div>
      <div className="energy-payout"><span className="energy-payout-icon" aria-hidden="true">↗</span><div><p>Upcoming Payout</p><strong>$5,343.00</strong></div><button type="button" onClick={onSignup}>Request Payment <span aria-hidden="true">→</span></button></div>
      <div className="energy-dash-grid">
        <section className="energy-output"><div className="energy-card-title"><h4>Output overview</h4><span>THIS WEEK ↗</span></div><p><strong>19,270</strong> MWh <span>+12.4%</span></p><div className="energy-chart" role="img" aria-label="Illustrative output bar chart: six dates April 12 to 17, five descending bars at 86, 58, 36, 24 and 14 percent."><div className="energy-chart-grid"><span>100%</span><span>50%</span><span>0%</span></div><div className="energy-bars">{[86, 58, 36, 24, 14].map((height, i) => <div key={i} className="energy-bar-column"><div className="energy-bar" style={{ height: `${height}%` }} /><span>Apr {12 + i}</span></div>)}<div className="energy-bar-column energy-empty-date"><span>Apr 17</span></div></div></div></section>
        <section className="energy-news"><div className="energy-card-title"><h4>Latest News</h4><span>↗</span></div><article><div className="energy-news-art energy-news-art-one" aria-hidden="true"><i /><i /><i /></div><div><small>GRID INTELLIGENCE · 4 MIN</small><h5>A smarter way to balance tomorrow’s grid</h5><p>Connecting clean energy, in real time.</p></div></article><article><div className="energy-news-art energy-news-art-two" aria-hidden="true"><i /><i /><i /></div><div><small>RENEWABLES · 3 MIN</small><h5>Storage is changing the energy landscape</h5><p>More resilience. Endless possibilities.</p></div></article><p className="energy-demo-caption">Concept dashboard · Not live account data</p></section>
      </div>
      <section className="energy-opportunities"><div className="energy-card-title"><h4>Renewable Opportunities</h4><span>EXPLORE ALL ↗</span></div><div className="energy-tiles">{[["Wind Park", "12.5", "MW", "wind"], ["Solar Park", "24.0", "MW", "solar"], ["Hydro Unit", "18.0", "MW", "hydro"], ["Battery Hub", "40.0", "MWh", "battery"]].map(([name, amount, unit, icon]) => <button type="button" key={name} onClick={onSignup}><span className="energy-tile-icon"><EnergyIcon kind={icon} /></span><div><h5>{name}</h5><p>{amount} <span>{unit}</span></p></div><span className="energy-tile-arrow" aria-hidden="true">↗</span></button>)}</div></section>
      <p className="energy-dash-disclaimer">Illustrative concept · Not live account data</p>
    </div>
  </div>;
}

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
        <a href="#energy-hero" onClick={e => { e.preventDefault(); scrollToTime(3.2); }} aria-label="Ambrel Grid home"><Logo /></a>
        <nav className="energy-nav-links" aria-label="Energy platform navigation">
          <button type="button" onClick={() => scrollToTime(5.7)}>Product</button>
          <div className="energy-features-wrap"><button type="button" aria-expanded={featuresOpen} aria-controls="energy-features" onClick={() => setFeaturesOpen(!featuresOpen)}>Features <span aria-hidden="true">{featuresOpen ? '−' : '+'}</span></button>
            {featuresOpen && <div className="energy-features-menu" id="energy-features" onKeyDown={e => { if (e.key === 'Escape') { setFeaturesOpen(false); (rootRef.current?.querySelector('[aria-controls="energy-features"]') as HTMLButtonElement)?.focus(); } }}><button type="button" onClick={() => scrollToTime(5.7)}>Generation & storage</button><button type="button" onClick={() => scrollToTime(14.7)}>Intelligent routing</button><button type="button" onClick={() => scrollToTime(22.6)}>Dashboard preview</button></div>}
          </div>
          <button type="button" onClick={() => scrollToTime(14.7)}>Solutions</button>
          <a href="/pricing">Pricing</a>
        </nav>
        <button type="button" className="energy-nav-cta" onClick={onSignup}>Get started <span aria-hidden="true">↗</span></button>
      </header>
      <main>
        <section id="energy-hero" className="energy-moment energy-hero" data-moment="hero" aria-label="Grid intelligence">
          <Eyebrow>GRID INTELLIGENCE</Eyebrow>
          <h1><Scramble text="Next-Generation" /><Scramble text="Energy Networks" line={1} /></h1>
          <p className="energy-description">A resilient platform for storage, routing and load balancing in real time. Plan, monitor and scale clean power without limits.</p>
          <div className="energy-hero-buttons"><button type="button" className="energy-primary" onClick={onSignup}>Get started<span className="energy-plus" aria-hidden="true">+</span></button><button type="button" className="energy-secondary" onClick={onLogin}>Request demo</button></div>
        </section>
        <section className="energy-moment energy-platform" data-moment="platform" aria-hidden="true" aria-label="About the platform">
          <Eyebrow>ABOUT THE PLATFORM</Eyebrow>
          <h2><Scramble text="One Platform." /><Scramble text="Endless Energy Possibilities." line={1} /></h2>
          <p className="energy-description">We unify generation, storage and demand into a single solution — so you can focus on growth, not maintaining the grid.</p>
        </section>
        <section className="energy-moment energy-solution" data-moment="solution" aria-hidden="true" aria-label="The solution"><Eyebrow>THE SOLUTION</Eyebrow><h2><Scramble text="The Future of Clean Power" /><Scramble text="Starts Here" line={1} /></h2></section>
        <section className="energy-dashboard-moment" data-moment="dashboard" aria-hidden="true"><Dashboard onSignup={onSignup} onLogin={onLogin} /></section>
      </main>
      <div className="energy-scroll-hint"><span className="energy-scroll-mouse" aria-hidden="true"><i /></span>Scroll to explore<span className="energy-hint-line" aria-hidden="true" /></div>
      <div className="energy-bottom"><span>AMBREL GRID — CONCEPT EXPERIENCE</span><div><button type="button" onClick={() => scrollToTime(3.2)}>01</button><button type="button" onClick={() => scrollToTime(5.7)}>02</button><button type="button" onClick={() => scrollToTime(14.7)}>03</button><button type="button" onClick={() => scrollToTime(22.6)}>04</button></div><button type="button" onClick={onLogin}>InspireTrade login ↗</button></div>
      <div className="energy-progress" aria-hidden="true"><div className="energy-progress-line" /></div>
      {fallback && <span className="energy-fallback-note" role="status">Animation unavailable — scroll to explore the platform.</span>}
    </div>
  </div>;
}
