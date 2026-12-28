import { useEffect, useState } from 'react';
import { fetchGiveawayStatusAuthed, shouldShowGiveaway, type GiveawayStatus } from '@/lib/giveaway';

/** Decorative artwork is original SVG; event claims always come from the server. */
export default function GiveawayBanner({ onOpen }: { onOpen: () => void }) {
  const [status, setStatus] = useState<GiveawayStatus | null>(null);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    let active = true;
    const refresh = () => { void fetchGiveawayStatusAuthed().then(s => { if (active) setStatus(s); }); };
    refresh();
    const interval = window.setInterval(() => { setNow(Date.now()); refresh(); }, 30_000);
    return () => { active = false; clearInterval(interval); };
  }, []);
  if (!shouldShowGiveaway(status) || !status || status.deadlineMs <= now) return null;
  return <button type="button" className="energy-giveaway-banner" onClick={onOpen} aria-label="View the Christmas giveaway">
    <svg className="energy-giveaway-art" viewBox="0 0 600 390" fill="none" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="giveaway-pine" x1="450" y1="20" x2="580" y2="340" gradientUnits="userSpaceOnUse"><stop stopColor="#89968c"/><stop offset="1" stopColor="#18211e"/></linearGradient>
        <linearGradient id="giveaway-coat" x1="320" y1="90" x2="430" y2="300" gradientUnits="userSpaceOnUse"><stop stopColor="#737775"/><stop offset="1" stopColor="#171d1a"/></linearGradient>
        <linearGradient id="giveaway-ribbon" x1="50" y1="0" x2="120" y2="100" gradientUnits="userSpaceOnUse"><stop stopColor="#6ef0b4"/><stop offset=".5" stopColor="#0e9561"/><stop offset="1" stopColor="#064c34"/></linearGradient>
        <radialGradient id="giveaway-snow"><stop stopColor="#f4f6f4"/><stop offset="1" stopColor="#9ea7a1"/></radialGradient>
      </defs>
      {/* Layered snowy pine with a silver star. */}
      <path d="M504 28 548 120h-19l35 65h-23l39 77H425l36-77h-19l34-65h-17l45-92Z" fill="url(#giveaway-pine)" stroke="#c6d4ca" strokeOpacity=".3"/>
      <path d="m504 39-24 64 27-9 22 21m-34 15-33 43 33-10 42 20m-45 9-42 52 51-10 51 20" stroke="#dbe6de" strokeWidth="8" strokeLinecap="round" opacity=".65"/>
      <path d="m504 5 5 15 16 1-12 10 3 15-12-9-13 9 4-15-13-10 16-1 6-15Z" fill="#e6e9e6" stroke="#a2aaa4" strokeWidth="2"/>
      {[ [481,106],[529,146],[471,180],[539,217],[503,239],[504,69] ].map(([x,y],i)=><circle key={i} cx={x} cy={y} r="4" fill="#e4fff0" />)}
      {/* Santa in graphite, with a white beard, hat trim and sunglasses. */}
      <path d="M302 290c-10-73-3-121 49-139 51-9 91 31 106 111l-13 48H307Z" fill="url(#giveaway-coat)" stroke="#a2aca5" strokeWidth="2"/>
      <path d="M340 165c-7 42 8 73 34 93 36-19 47-48 31-91" fill="#e8e9e6"/>
      <ellipse cx="373" cy="131" rx="40" ry="46" fill="#b9bcb4"/>
      <path d="M335 134c-10 11-6 39 4 58l34 24 33-24c12-21 16-44 5-58-3 19-16 23-37 24-23 0-34-9-39-24Z" fill="#e4e7e2"/>
      <path d="M338 137c11-5 18 0 34 8 15-9 24-13 36-8-6 20-21 18-35 10-17 10-30 9-35-10Z" fill="#f6f7f2"/>
      <path d="m338 118 31 3-3 15-21-1-7-17Zm38 3 31-3-6 17-21 1-4-15Z" fill="#101916" stroke="#d9e3db" strokeWidth="2"/>
      <path d="M365 123h17" stroke="#111" strokeWidth="4"/>
      <path d="M335 104c4-49 60-66 83-12l-20-5-15-23c-21 4-31 19-31 40" fill="#313b35" stroke="#8a978d" strokeWidth="2"/>
      <path d="M333 107c21-13 48-17 76-4" stroke="#f3f4ee" strokeWidth="15" strokeLinecap="round"/>
      <circle cx="419" cy="96" r="10" fill="#f4f6ef"/>
      <path d="M428 225c25-4 28-29 15-41l-7-23c-2-8-10-6-10 2v17c-18-4-27 6-21 21l7 15" fill="#4e5d52" stroke="#b5c4ba" strokeWidth="4"/>
      {/* Snow bank and gift boxes. */}
      <path d="M45 365c35-40 79-29 111-37 43-12 60-39 105-29 58-20 111 19 158 11 47-16 79 8 126 6l55 74H0l45-25Z" fill="url(#giveaway-snow)"/>
      {[ [94,270,82],[455,273,72],[520,309,60] ].map(([x,y,size],i)=><g key={i} transform={`translate(${x} ${y})`}><path d={`M0 10 ${size} 0v${size}L0 ${size+10}Z`} fill="#151f19" stroke="#8b9b90" strokeWidth="2"/><path d={`M${size*.4} 6h${size*.18}v${size+1}h-${size*.18}z`} fill="url(#giveaway-ribbon)"/><path d={`M0 ${size*.42} ${size} ${size*.32}v12L0 ${size*.42+12}Z`} fill="#159e67"/><path d={`M${size*.5} 5c-37-29-38 6 0 0 35-30 36 4 0 0Z`} stroke="#69ddb0" strokeWidth="5"/></g>)}
    </svg>
    <span className="energy-giveaway-sign"><span className="energy-giveaway-kicker">Christmas</span><strong>GIVEAWAY</strong><span className="energy-giveaway-prize">${status.poolUsd.toLocaleString()} in prop accounts</span><span className="energy-giveaway-banner-cta">{status.entered ? 'View your entry' : 'Join the giveaway'} <span aria-hidden="true">↗</span></span></span>
  </button>;
}
