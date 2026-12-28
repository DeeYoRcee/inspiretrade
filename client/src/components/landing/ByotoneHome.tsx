import { useEffect, useRef, useState } from "react";
import "./byotone-home.css";

type Props = {
  reduced: boolean;
  onLogin: () => void;
  onSignup: () => void;
  overlayOpen?: boolean;
};

const CHAPTERS = [
  ["A", "Introduction", "introduction"],
  ["B", "The experience", "experience"],
  ["C", "What to expect", "expect"],
  ["D", "Harmonic beings", "harmonic"],
  ["E", "Real voices", "voices"],
  ["F", "Body & space", "spaces"],
  ["G", "Questions", "questions"],
  ["H", "Your signal", "signal"],
] as const;

const FAQ = [
  ["What actually happens in a session?", "You lie down and stop working. Sound moves around the room and through the floor, low frequencies passing through your chest and spine. The same things keep happening to people: shoulders dropping, breath slowing, whole rooms settling at once, nothing asked of you at any point."],
  ["How is this different from a traditional sound bath?", "A sound bath is a room full of vibration made with bowls and gongs, an idea centuries old that still works. The format stopped evolving decades ago, so we kept the intent and rebuilt the instrument: modular synthesizers, spatial arrays and sub-bass, performed live and shaped to the room’s size, materials and acoustics. Same lineage, Nada Yoga and kankyō ongaku included, different century."],
  ["Do I have to meditate or do anything at all?", "Nothing: no lotus posture, no instructions, no app to log into, no meditating correctly. Sound skips the thinking part, low-frequency resonance builds an environment your nervous system wants to mirror on its own. If you fall asleep, that counts too."],
  ["How does sound change my brain state?", "Your neurons like to follow a rhythm. Play 200 Hz into one ear and 208 Hz into the other and the brain hears an 8 Hz pulse that exists nowhere in the room, assembled by your own brainstem. Neurons fall into step with that rhythm, which is called entrainment: different rhythms invite different states, from sharp focus down to deep sleep. We weave those pulses live inside layered music, which the brain tracks far more closely than a bare looping tone."],
  ["Is there real science here or is this wellness talk?", "We are not healers and we don’t hide it: no cure-all frequencies, no chakra maps, no sacred geometry. What we work with is measurable, binaural, monaural and isochronic beats the brain phase-locks to, sub-bass you feel rather than hear, psychoacoustic design tuned to the room. The benefits are not supernatural, only the biological byproduct of stress reduction, emotional processing and nervous-system regulation."],
  ["Is it loud?", "Deep, not loud. Ordinary music grabs attention with hooks and volume jumps, ours is built the other way: nothing sudden or jumping at you. The sub-bass sits low enough to feel in your chest rather than hear, which is why people describe the room as quiet, then notice the floor is moving."],
];

const VOICES = [
  { quote: "I felt like I was moving through different layers of consciousness. And at some point, I completely lost track of what was happening around me. I left feeling lighter, more open, and deeply connected to myself.", name: "Sara Ht", role: "Solo Adventure Traveler, @alloverwithsara" },
  { quote: "It was a mind, body and soul experience. I definitely felt like I was transported to a place and a time. It was emotional and it was somehow very intense, but still felt peaceful and tranquil.", name: "DWY", role: "Recording Artist, Musician & Songwriter" },
  { quote: "It was very physical. I felt the presence of a movement around my body. And as I was closing my eyes, I saw vivid images. That was very unique. I don’t think I’ve experienced that before.", name: "Hitoshi Inoue", role: "Cinematographer" },
  { quote: "You feel like you’re going on a trip, like you’re traveling within your body, emotions. It’s really something very unique that clears things out and you come out of the session rejuvenated.", name: "Audrey Montgaillard", role: "Market Director at Balenciaga" },
  { quote: "Just as a heavy fan of electronic music, like this was 100% my part. So we started doing them in the wooden room at my office, and it was immediately clear that this could be something transformative.", name: "Rob English", role: "CEO/CCO at THE WORK" },
  { quote: "It’s something that you need to reset your mood, to recollect yourself and basically to relax. He made me fly through open space and land on some planets.", name: "Anton Rancin", role: "VP Marketing at Renpho" },
];

/** A self-contained, procedural grain cloud: no third-party media or tracking.
 * Pauses in background tabs; reduced motion paints only on resize/scroll. */
function FrequencyField({ reduced }: { reduced: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const points = Array.from({ length: window.innerWidth < 700 ? 1500 : 3400 }, (_, i) => {
      const y = 1 - (i / 3400) * 2;
      // Uniform directions with deterministic radial grain.
      const latitude = Math.acos(1 - 2 * ((i * 0.61803398875) % 1));
      const longitude = i * 2.39996323;
      const radius = 0.72 + 0.28 * ((Math.sin(i * 127.1 + y) * 43758.5453) % 1 + 1) / 2;
      return { x: Math.sin(latitude) * Math.cos(longitude) * radius, y: Math.cos(latitude) * radius, z: Math.sin(latitude) * Math.sin(longitude) * radius, size: 0.4 + (i % 5) * 0.22 };
    });
    let width = 0;
    let height = 0;
    let frame = 0;
    let time = 0;
    let lastTime = 0;
    let progress = 0;
    const draw = () => {
      ctx.clearRect(0, 0, width, height);
      const radius = Math.min(width * 0.48, height * 0.49);
      const angle = time * 0.000065 + progress * 2;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      for (let i = 0; i < points.length; i++) {
        const p = points[i];
        const x = p.x * cos - p.z * sin;
        const z = p.x * sin + p.z * cos;
        const wave = 1 + Math.sin(p.y * 8 + time * 0.0005 + progress * 7) * 0.11;
        const perspective = 2.8 / (2.8 - z * 0.55);
        const px = width * (0.5 + Math.sin(progress * Math.PI * 2) * 0.12) + x * radius * wave * perspective;
        const py = height * 0.52 + p.y * radius * wave * perspective;
        ctx.fillStyle = `rgba(186,204,142,${(0.16 + (z + 1) * 0.22).toFixed(2)})`;
        ctx.fillRect(px, py, p.size * perspective, p.size * perspective);
      }
    };
    const tick = (now: number) => {
      if (document.hidden) return;
      // Cap rendering at 30fps and don't jump after a suspended tab resumes.
      if (now - lastTime >= 32) {
        time += Math.min(now - lastTime, 64);
        lastTime = now;
        draw();
      }
      frame = requestAnimationFrame(tick);
    };
    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw();
    };
    const scroll = () => {
      progress = window.scrollY / Math.max(1, document.documentElement.scrollHeight - height);
      if (reduced) draw();
    };
    const visibility = () => {
      cancelAnimationFrame(frame);
      if (!document.hidden && !reduced) frame = requestAnimationFrame(tick);
    };
    resize();
    scroll();
    if (!reduced) frame = requestAnimationFrame(tick);
    window.addEventListener("resize", resize);
    window.addEventListener("scroll", scroll, { passive: true });
    document.addEventListener("visibilitychange", visibility);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
      window.removeEventListener("scroll", scroll);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [reduced]);
  return <canvas ref={canvasRef} className="byo-field" aria-hidden="true" />;
}

function Chapter({ index }: { index: number }) {
  return <div className="byo-chapter"><span>[ {CHAPTERS[index][0]} ]</span><span>{CHAPTERS[index][1]}</span><span>Byotōne®</span></div>;
}

export default function ByotoneHome({ reduced, onLogin, onSignup, overlayOpen = false }: Props) {
  const [entered, setEntered] = useState(() => {
    try { return overlayOpen || sessionStorage.getItem("byo-entered") === "1"; } catch { return overlayOpen; }
  });
  const [sound, setSound] = useState(false);
  const [audioError, setAudioError] = useState("");
  const [active, setActive] = useState(0);
  const [voice, setVoice] = useState(0);
  const [menu, setMenu] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const silentRef = useRef<HTMLButtonElement>(null);
  const brandRef = useRef<HTMLAnchorElement>(null);
  const gateOpen = !entered && !overlayOpen;

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.isIntersecting) setActive(Number((entry.target as HTMLElement).dataset.chapter));
      }
    }, { rootMargin: "-35% 0px -45% 0px" });
    root.querySelectorAll("[data-chapter]").forEach(section => observer.observe(section));
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!gateOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    silentRef.current?.focus();
    return () => { document.body.style.overflow = previous; };
  }, [gateOpen]);

  useEffect(() => {
    if (!sound || overlayOpen) return;
    let context: AudioContext;
    try { context = new AudioContext(); } catch {
      setSound(false);
      setAudioError("Sound is unavailable in this browser. You can continue in silence.");
      return;
    }
    const gain = context.createGain();
    gain.gain.setValueAtTime(0, context.currentTime);
    gain.gain.linearRampToValueAtTime(0.018, context.currentTime + 1.5);
    gain.connect(context.destination);
    const oscillators = [110, 164.81, 220.5].map(frequency => {
      const oscillator = context.createOscillator();
      oscillator.type = "sine";
      oscillator.frequency.value = frequency;
      oscillator.connect(gain);
      oscillator.start();
      return oscillator;
    });
    const resume = () => { void context.resume().catch(() => { setSound(false); }); };
    const visibility = () => {
      if (document.hidden) void context.suspend().catch(() => {});
      else resume();
    };
    resume();
    document.addEventListener("visibilitychange", visibility);
    return () => {
      document.removeEventListener("visibilitychange", visibility);
      oscillators.forEach(oscillator => oscillator.stop());
      void context.close().catch(() => {});
    };
  }, [sound, overlayOpen]);

  const enter = (withSound: boolean) => {
    setEntered(true);
    setSound(withSound);
    try { sessionStorage.setItem("byo-entered", "1"); } catch { /* storage is optional */ }
    requestAnimationFrame(() => brandRef.current?.focus());
  };
  const jump = (id: string) => {
    setMenu(false);
    document.getElementById(id)?.scrollIntoView({ behavior: reduced ? "instant" : "smooth", block: "start" });
  };

  return (
    <div ref={rootRef} className={`byo-home${reduced ? " byo-reduced" : ""}`}>
      <div className="byo-atmosphere" aria-hidden="true" />
      <FrequencyField reduced={reduced} />
      <div className="byo-scanlines" aria-hidden="true" />
      {gateOpen && <div className="byo-gate" role="dialog" aria-modal="true" aria-labelledby="byo-gate-title">
        <span className="byo-wordmark">byotōne<span>®</span></span>
        <div className="byo-gate-body">
          <span className="byo-cross" aria-hidden="true">✳</span>
          <p className="byo-eyebrow">Before we begin</p>
          <h1 id="byo-gate-title">Experience a<br />new audio journey</h1>
          <p>We recommend enabling sound to get immersed<br className="byo-desktop" /> and enjoy the full experience.</p>
          <div className="byo-gate-actions">
            <button type="button" className="byo-pill" onClick={() => enter(true)}>Enter with sound <span aria-hidden="true">↗︎</span></button>
            <button ref={silentRef} type="button" className="byo-text-button" onClick={() => enter(false)}>Continue in silence <span aria-hidden="true">↗︎</span></button>
          </div>
        </div>
        <p className="byo-eyebrow">Take a breath. Make room for yourself.</p>
      </div>}
      <div {...(gateOpen || overlayOpen ? { inert: "" } : {}) as Record<string, string>} aria-hidden={gateOpen || overlayOpen ? true : undefined}>
        <a className="byo-skip" href="#introduction">Skip to content</a>
        <header className="byo-header">
          <a ref={brandRef} className="byo-wordmark" href="#introduction" aria-label="Byotōne home" onClick={e => { e.preventDefault(); jump("introduction"); }}>byotōne<span>®</span></a>
          <span className="byo-header-tag">Live frequencies.<br />Human connection.</span>
          <nav className="byo-actions" aria-label="Homepage navigation">
            <button className="byo-text-button byo-desktop" type="button" onClick={onLogin}>Log in <span aria-hidden="true">↗︎</span></button>
            <button className="byo-pill" type="button" onClick={onSignup}>Get in tune <span aria-hidden="true">↗︎</span></button>
            <button type="button" className="byo-menu-toggle" aria-label={menu ? "Close navigation" : "Open navigation"} aria-expanded={menu} aria-controls="byo-navigation" onClick={() => setMenu(!menu)}>{menu ? "−" : "+"}</button>
          </nav>
        </header>
        {menu && <nav id="byo-navigation" className="byo-menu" aria-label="Chapters" onKeyDown={e => { if (e.key === "Escape") { setMenu(false); (rootRef.current?.querySelector(".byo-menu-toggle") as HTMLButtonElement)?.focus(); } }}>
          {CHAPTERS.map(([letter, label, id]) => <button type="button" key={id} onClick={() => jump(id)}><span>[ {letter} ]</span>{label}<span aria-hidden="true">↗︎</span></button>)}
          <button type="button" onClick={() => { setMenu(false); onLogin(); }}><span>↗︎</span>InspireTrade log in</button>
        </nav>}
        <aside className="byo-frequencies" aria-label="Brainwave frequencies">
          {["Gamma", "Beta", "Alpha", "Theta", "Delta"].map((label, i) => <span key={label} className={Math.min(4, Math.floor(active * 4 / 7)) === i ? "is-active" : ""}><i />{label}</span>)}
        </aside>
        <main>
          <section id="introduction" data-chapter="0" className="byo-section byo-hero">
            <Chapter index={0} />
            <p className="byo-eyebrow byo-hero-kicker">A different state of being</p>
            <h1>Your nervous system<br />is overloaded<span>It’s time to regulate it</span></h1>
            <div className="byo-section-bottom"><p>Byotōne creates live somatic experiences designed to move your body from stress and overwhelm into calm and focus, with signals to regulate your mind.</p><button type="button" className="byo-round" aria-label="Discover the experience" onClick={() => jump("experience")}>↓</button></div>
            <span className="byo-coordinates" aria-hidden="true">40 Hz — 0.5 Hz<br />From noise to presence</span>
          </section>
          <section id="experience" data-chapter="1" className="byo-section">
            <Chapter index={1} />
            <div className="byo-section-content"><p className="byo-eyebrow">Less noise. More feeling.</p><h2>A regulator for<br />your nervous<br /><em>system</em></h2><p className="byo-copy">At the convergence of Nada Yoga, somatic practice and Japanese kankyō ongaku, we reimagine the traditional sound bath through spatial design and live technology.</p><button type="button" className="byo-underlink" onClick={() => jump("expect")}>Explore the experience <span aria-hidden="true">↗︎</span></button></div>
            <span className="byo-annotation" aria-hidden="true">[ Signal received ]<br />Your body knows the way.</span>
          </section>
          <section id="expect" data-chapter="2" className="byo-section byo-align-right">
            <Chapter index={2} />
            <div className="byo-section-content"><p className="byo-eyebrow">Let go of the outside</p><h2>What to<br /><em>expect</em></h2><p className="byo-copy">During a session, you’ll be overcome with a deep sense of calm and a renewed energy. You can even experience vivid visual imagery and emotional release usually reached through deep meditation.</p><button type="button" className="byo-underlink" onClick={() => jump("harmonic")}>Find your frequency <span aria-hidden="true">↗︎</span></button></div>
          </section>
          <section id="harmonic" data-chapter="3" className="byo-section byo-centered">
            <Chapter index={3} /><div className="byo-section-content"><p className="byo-eyebrow">Different frequencies. One connection.</p><h2>We are all<br /><em>harmonic beings</em></h2><p className="byo-copy">Byotōne composes live frequencies, spatial movement and low vibrations that the body can naturally follow, helping the system shift from tension into regulation.</p><div className="byo-wave" aria-hidden="true">{Array.from({ length: 45 }, (_, i) => <i key={i} style={{ height: `${12 + Math.sin(i * 0.5) ** 2 * 48}px`, animationDelay: `${i * -0.1}s` }} />)}</div></div>
          </section>
          <section id="voices" data-chapter="4" className="byo-section byo-voices">
            <Chapter index={4} /><div className="byo-section-content"><p className="byo-eyebrow">Human experiences. Shared.</p><h2>Real voices,<br /><em>real shifts</em></h2><p className="byo-copy">Hear from our community of people who experienced more than sound: a physical reset for stress, focus and nervous-system overload.</p>
              <div className="byo-testimonial" aria-live="polite" aria-atomic="true"><blockquote key={voice}>“{VOICES[voice].quote}”</blockquote><p>{VOICES[voice].name}<span>{VOICES[voice].role}</span></p></div>
              <div className="byo-carousel-controls"><span className="byo-eyebrow">0{voice + 1} / 0{VOICES.length}</span><button type="button" className="byo-round" aria-label="Previous testimonial" onClick={() => setVoice((voice + VOICES.length - 1) % VOICES.length)}>←</button><button type="button" className="byo-round" aria-label="Next testimonial" onClick={() => setVoice((voice + 1) % VOICES.length)}>→</button></div>
            </div>
          </section>
          <section id="spaces" data-chapter="5" className="byo-section byo-align-right">
            <Chapter index={5} /><div className="byo-section-content"><p className="byo-eyebrow">An atmosphere you can feel</p><h2>Sound for<br /><em>body and space</em></h2><p className="byo-copy">We create live sound rituals, nervous-system resets and bespoke sonic environments for spaces that need calm, focus and presence.</p><div className="byo-service-list"><span>01 / Live sound rituals</span><span>02 / Nervous-system resets</span><span>03 / Bespoke sonic environments</span></div><button type="button" className="byo-underlink" onClick={() => jump("signal")}>Let’s create a connection <span aria-hidden="true">↗︎</span></button></div>
          </section>
          <section id="questions" data-chapter="6" className="byo-section byo-questions">
            <Chapter index={6} /><div className="byo-section-content"><p className="byo-eyebrow">A little clarity</p><h2>Questions,<br /><em>answered</em></h2><p className="byo-copy">New to somatic sound? Discover what makes the experience different, how it works and why the body responds so deeply.</p>
              <div className="byo-faq">{FAQ.map(([question, answer], i) => <details key={question}><summary><span className="byo-faq-number">0{i + 1}</span><span>{question}</span><span className="byo-faq-plus" aria-hidden="true">+</span></summary><p>{answer}</p></details>)}</div>
            </div>
          </section>
          <section id="signal" data-chapter="7" className="byo-section byo-centered byo-contact">
            <Chapter index={7} /><div className="byo-section-content"><p className="byo-eyebrow">Every connection begins with a signal</p><h2>Send us<br /><em>your signal</em></h2><p className="byo-copy">Leave a voice message to share your experience, open a collaboration, or tell us what kind of atmosphere you want to create.</p><button type="button" className="byo-pill" onClick={onSignup}>Start a connection <span aria-hidden="true">↗︎</span></button><p className="byo-reference-email">contact@byotone.com</p></div>
            <footer className="byo-footer"><span className="byo-wordmark">byotōne<span>®</span></span><p>Design study based on Byotōne. Not affiliated.<br />Reference text and testimonials describe Byotōne, not InspireTrade.<br /><button type="button" onClick={onLogin}>Open InspireTrade</button> · <a href="/privacy-policy">Privacy</a> · <a href="/terms">Terms</a></p><button type="button" className="byo-round" aria-label="Back to top" onClick={() => jump("introduction")}>↑</button></footer>
          </section>
        </main>
        <div className="byo-bottom-frame"><span>[ {CHAPTERS[active][0]} — {CHAPTERS[active][1]} ]</span><span className="byo-bottom-hint">Scroll to regulate ↓</span><button type="button" className="byo-sound" aria-pressed={sound} onClick={() => { setAudioError(""); setSound(!sound); }}><span aria-hidden="true">{sound ? "▂▅▃▆" : "▁▁▁▁"}</span> Sound {sound ? "on" : "off"}</button></div>
        <p className="byo-audio-error" role="status">{audioError}</p>
      </div>
    </div>
  );
}
