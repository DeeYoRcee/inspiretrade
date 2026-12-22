/**
 * CertificateTemplate — PHASE 105. The ONE shared A4-landscape certificate
 * sheet (owner request: the payout certificate must look EXACTLY like the
 * achievement certificate — same layout, colors, fonts, gold frame and
 * effects; only the TEXTS differ, passed as props).
 *
 * Visual identity (verbatim from the achievement certificate):
 *   · dark near-black sheet in a thick animated-looking gold gradient frame;
 *   · logo top-left, "CERTIFICATE ID"-style label + monospace gold ID top-right;
 *   · small gold kicker, huge gold-gradient letter-spaced title, small subtitle;
 *   · "presented to" + italic serif gold-gradient recipient + hairline;
 *   · translucent gold-bordered info box with the big gold monospace figure;
 *   · optional meta rows + footnote INSIDE the box (payout extras);
 *   · date bottom-left, CEO signature artwork + caption bottom-right.
 *
 * Both sheets lock the A4 ratio only from sm up (phones grow with content —
 * PHASE 104), and the callers capture this node with html-to-image (pixelRatio
 * 4) for PNG / PDF — keep the classes inline-style-free where capture fidelity
 * matters. Reduced markup duplication: CertificatePage and PayoutCertificatePage
 * both render THIS component.
 */
import { useEffect, useRef, useState, type Ref, type ReactNode } from "react";

export interface CertificateTemplateProps {
  /** element id used by html-to-image capture (document.getElementById) */
  sheetId?: string;
  /** capture wrapper ref (the flex justify-center div, as both pages use) */
  innerRef?: Ref<HTMLDivElement>;
  /** top-right label ("Certificate ID" / "Payout ID") + its monospace value */
  headerIdLabel: string;
  headerId: string;
  /** small gold kicker above the title */
  kicker: string;
  /** the big gold-gradient uppercase title */
  title: string;
  /** the small uppercase line under the title */
  subtitle: string;
  /** "This certificate is proudly presented to" */
  presentedLabel: string;
  /** the recipient — italic serif, gold gradient */
  name: string;
  /** info-box label ("NET P&L" / "Payout Amount") */
  statLabel: string;
  /** the hero figure — big gold monospace (node so callers can add a USD suffix) */
  statValue: ReactNode;
  /** bottom-left date label ("DATE OF ISSUE") + its value */
  footerDateLabel: string;
  footerDate: string;
  /** extra small rows inside the info box (payout: prop account / size / status) */
  metaRows?: Array<[string, ReactNode]>;
  /** the tiny italic line inside the info box, under the meta rows */
  footnote?: string;
}

const DARK = "linear-gradient(135deg, #0a0a0a 0%, #141414 55%, #1a1408 100%)";
// P188 R8 (owner) — the certificate keeps the DESKTOP A4-landscape
// composition on every device: the sheet renders at a fixed 1000×707 and is
// uniformly SCALED to the container width (never re-flowed, never shrunk into
// a different vertical layout). The scale lives on a wrapper div, so the
// html-to-image capture (#sheetId) still grabs the full-resolution sheet.
const BASE_W = 1000;
const BASE_H = Math.round((BASE_W * 210) / 297);
const GOLD_TEXT = "linear-gradient(120deg, #d4af37, #f9ec9f 40%, #d4af37 70%, #f5e08a)";
const GOLD_FRAME = "linear-gradient(120deg, #d4af37, #f5e08a 30%, #a8842a 60%, #f5e08a 85%, #d4af37)";

export function CertificateTemplate({
  sheetId,
  innerRef,
  headerIdLabel,
  headerId,
  kicker,
  title,
  subtitle,
  presentedLabel,
  name,
  statLabel,
  statValue,
  footerDateLabel,
  footerDate,
  metaRows,
  footnote,
}: CertificateTemplateProps) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width ?? BASE_W;
      setScale(Math.min(1, w / BASE_W));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={innerRef} className="flex justify-center">
      <div ref={wrapRef} className="relative w-full max-w-[1000px]" style={scale < 1 ? { height: BASE_H * scale + 4 } : undefined}>
        <div
          className="absolute left-0 top-0 origin-top-left"
          style={{ width: BASE_W, height: BASE_H, transform: `scale(${scale})` }}
        >
      <div
        id={sheetId}
        className="relative flex w-full flex-col overflow-hidden rounded-sm p-1 aspect-[297/210]"
        style={{ background: DARK }}
      >
        {/* thick gold frame */}
        <div className="h-full rounded-sm" style={{ padding: "6px", background: GOLD_FRAME }}>
          <div className="flex h-full w-full flex-col justify-between p-[26px]" style={{ background: DARK }}>
            {/* header: logo · ID */}
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                <img src="/logo.png" alt="InspireTrade" draggable={false} onDragStart={(e) => e.preventDefault()} onContextMenu={(e) => e.preventDefault()} className="select-none h-11 w-auto object-contain" />
              </div>
              <div className="text-right">
                <p className="text-[10px] uppercase tracking-[0.3em] text-[#f5e08a]">{headerIdLabel}</p>
                <p className="font-mono text-sm font-bold text-[#f5e08a]">{headerId}</p>
              </div>
            </div>

            {/* title block — kicker/subtitle render only when provided (P112:
                the payout sheet ships without both) */}
            <div className="text-center">
              {kicker ? <p className="text-[11px] uppercase tracking-[0.45em] text-[#f5e08a]/80">{kicker}</p> : null}
              <h1
                className={`text-5xl font-black uppercase tracking-[0.18em] text-transparent ${kicker ? "mt-1" : "mt-0"}`}
                style={{ background: GOLD_TEXT, WebkitBackgroundClip: "text", backgroundClip: "text" }}
              >
                {title}
              </h1>
              {subtitle ? <p className="mt-2 text-xs uppercase tracking-[0.25em] text-white/60">{subtitle}</p> : null}
            </div>

            {/* presented to */}
            <div className="text-center">
              <p className="text-[11px] uppercase tracking-[0.3em] text-white/50">{presentedLabel}</p>
              <p
                className="mt-1 text-4xl italic text-transparent"
                style={{
                  fontFamily: "Georgia, 'Times New Roman', serif",
                  letterSpacing: "0.06em",
                  background: GOLD_TEXT,
                  WebkitBackgroundClip: "text",
                  backgroundClip: "text",
                }}
              >
                {name}
              </p>
              <div className="mx-auto mt-2 h-px w-56" style={{ background: "linear-gradient(90deg, transparent, #d4af37, transparent)" }} />
            </div>

            {/* hero info box: label + big gold figure (+ payout meta / footnote) */}
            <div className="mx-auto w-full max-w-2xl rounded-md border border-[#d4af37]/30 bg-[#d4af37]/5 px-6 py-5 text-center">
              <p className="text-[10px] uppercase tracking-[0.3em] text-white/50">{statLabel}</p>
              <p
                className="mt-1 font-mono text-5xl font-bold leading-none"
                style={{ background: GOLD_TEXT, WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" }}
              >
                {statValue}
              </p>
              <div className="mx-auto mt-3 h-px w-56" style={{ background: "linear-gradient(90deg, transparent, #d4af37, transparent)" }} />
              {metaRows && metaRows.length > 0 && (
                <div className="mt-2.5 flex flex-wrap items-center justify-center gap-x-5 gap-y-1 text-[10px]">
                  {metaRows.map(([k, v], i) => (
                    <span key={i} className="inline-flex items-center gap-1.5 whitespace-nowrap">
                      <span className="uppercase tracking-[0.2em] text-white/50">{k}</span>
                      <span className="font-semibold text-white/90">{v}</span>
                    </span>
                  ))}
                </div>
              )}
              {footnote && (
                <p className="mx-auto mt-2 max-w-xl text-center text-[10px] italic leading-snug text-white/45">
                  {footnote}
                </p>
              )}
            </div>

            {/* footer: date · signature */}
            <div className="flex items-end justify-between">
              <div>
                <p className="text-[10px] uppercase tracking-[0.25em] text-white/50">{footerDateLabel}</p>
                <p className="text-sm font-semibold text-white">{footerDate}</p>
              </div>
              <div className="flex items-end gap-10">
                <div className="text-center">
                  <img
                    src="/signature.png"
                    alt="DeeYoRcee signature"
                    className="mx-auto h-11 w-auto max-w-[180px] object-contain"
                    style={{ filter: "invert(0.94) brightness(1.05) drop-shadow(0 0 6px rgba(245,224,138,0.35))" }}
                  />
                  <div className="mx-auto h-px w-40" style={{ background: "linear-gradient(90deg, transparent, #d4af37, transparent)" }} />
                  <p className="mt-1 text-[9px] uppercase tracking-[0.25em] text-white/50">CEO &amp; Founder - DeeYoRcee_Inspire</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
        </div>
      </div>
    </div>
  );
}
