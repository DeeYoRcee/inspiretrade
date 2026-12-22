/**
 * P117 (owner) — DEVICE-INDEPENDENT certificate export.
 *
 * Problem: the on-screen certificate sheets are responsive (Tailwind sm:
 * classes lock the A4 ratio only from sm up), and the download captured the
 * RENDERED node — a phone produced a phone-shaped capture, a desktop a
 * desktop-shaped one. The owner wants every download to look exactly like
 * the desktop version on every device.
 *
 * Fix: dedicated export-only sheets rendered OFF-SCREEN with INLINE STYLES
 * ONLY (no responsive classes, no media queries — media queries react to the
 * VIEWPORT, not the container, so a hidden fixed-size node would still get
 * phone styles if it used responsive classes). Both sheets are fixed
 * 1123×794 px — the A4-landscape ratio — so the PNG and the PDF page are
 * byte-identical in proportions on phone, tablet and desktop.
 *
 * The capture targets #cert-export-node inside an off-screen stage; the
 * on-screen viewing experience is unchanged.
 */
import type { ReactNode } from "react";

/** A4 landscape @96dpi — 1123/794 == 297/210 (the jsPDF page size). */
export const EXPORT_W = 1123;
export const EXPORT_H = 794;

const DARK = "linear-gradient(135deg, #0a0a0a 0%, #141414 55%, #1a1408 100%)";
const GOLD_TEXT = "linear-gradient(120deg, #d4af37, #f9ec9f 40%, #d4af37 70%, #f5e08a)";
const GOLD_FRAME = "linear-gradient(120deg, #d4af37, #f5e08a 30%, #a8842a 60%, #f5e08a 85%, #d4af37)";
const SANS = "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";
const MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace";
const SERIF = "Georgia, 'Times New Roman', serif";

const goldText: React.CSSProperties = {
  background: GOLD_TEXT,
  WebkitBackgroundClip: "text",
  backgroundClip: "text",
  color: "transparent",
};
const hairline = (w: number): React.CSSProperties => ({
  width: w,
  height: 1,
  margin: "0 auto",
  background: "linear-gradient(90deg, transparent, #d4af37, transparent)",
});

/** Off-screen export stage — laid out (never display:none) but far off-screen. */
export function ExportStage({ active, children }: { active: boolean; children: ReactNode }) {
  if (!active) return null;
  return (
    <div
      aria-hidden
      style={{ position: "fixed", left: "-20000px", top: 0, width: EXPORT_W, background: "#0b0d10" }}
    >
      {children}
    </div>
  );
}

export interface CertificateExportProps {
  /** must be "cert-export-node" (the capture target) */
  id: string;
  headerIdLabel: string;
  headerId: string;
  kicker: string;
  title: string;
  subtitle: string;
  presentedLabel: string;
  name: string;
  statLabel: string;
  statValue: ReactNode;
  footerDateLabel: string;
  footerDate: string;
  footnote?: string;
  /** P216 (owner) — optional label/value rows (Prop account, Account size) */
  metaRows?: Array<[string, ReactNode]>;
}

/** The achievement/payout sheet at a FIXED desktop layout (inline styles only). */
export function CertificateExportSheet({
  id, headerIdLabel, headerId, kicker, title, subtitle,
  presentedLabel, name, statLabel, statValue, footerDateLabel, footerDate, footnote, metaRows,
}: CertificateExportProps) {
  return (
    <div id={id} style={{ width: EXPORT_W, height: EXPORT_H, background: DARK, padding: 10, boxSizing: "border-box" }}>
      <div style={{ width: "100%", height: "100%", padding: 8, background: GOLD_FRAME, boxSizing: "border-box" }}>
        <div
          style={{
            width: "100%", height: "100%", boxSizing: "border-box", padding: "30px 36px",
            background: DARK, display: "flex", flexDirection: "column", justifyContent: "space-between",
          }}
        >
          {/* header: logo · ID */}
          <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between" }}>
            <img src="/logo.png" alt="InspireTrade" style={{ height: 46, width: "auto", objectFit: "contain" }} />
            <div style={{ textAlign: "right" }}>
              <p style={{ margin: 0, fontFamily: SANS, fontSize: 13, textTransform: "uppercase", letterSpacing: "0.3em", color: "#f5e08a" }}>{headerIdLabel}</p>
              <p style={{ margin: "4px 0 0", fontFamily: MONO, fontSize: 19, fontWeight: 700, color: "#f5e08a" }}>{headerId}</p>
            </div>
          </div>

          {/* title block */}
          <div style={{ textAlign: "center" }}>
            {kicker ? (
              <p style={{ margin: 0, fontFamily: SANS, fontSize: 15, textTransform: "uppercase", letterSpacing: "0.45em", color: "rgba(245,224,138,0.8)" }}>{kicker}</p>
            ) : null}
            <h1
              style={{
                margin: kicker ? "6px 0 0" : 0, fontFamily: SANS, fontSize: 58, fontWeight: 900,
                textTransform: "uppercase", letterSpacing: "0.18em", ...goldText,
              }}
            >
              {title}
            </h1>
            {subtitle ? (
              <p style={{ margin: "10px 0 0", fontFamily: SANS, fontSize: 15, textTransform: "uppercase", letterSpacing: "0.25em", color: "rgba(255,255,255,0.6)" }}>{subtitle}</p>
            ) : null}
          </div>

          {/* presented to */}
          <div style={{ textAlign: "center" }}>
            <p style={{ margin: 0, fontFamily: SANS, fontSize: 14, textTransform: "uppercase", letterSpacing: "0.3em", color: "rgba(255,255,255,0.5)" }}>{presentedLabel}</p>
            <p style={{ margin: "6px 0 0", fontFamily: SERIF, fontStyle: "italic", fontSize: 42, letterSpacing: "0.06em", ...goldText }}>{name}</p>
            <div style={{ ...hairline(280), marginTop: 10 }} />
          </div>

          {/* hero info box */}
          <div
            style={{
              margin: "0 auto", width: 680, boxSizing: "border-box", borderRadius: 8,
              border: "1px solid rgba(212,175,55,0.3)", background: "rgba(212,175,55,0.05)",
              padding: "22px 26px", textAlign: "center",
            }}
          >
            <p style={{ margin: 0, fontFamily: SANS, fontSize: 13, textTransform: "uppercase", letterSpacing: "0.3em", color: "rgba(255,255,255,0.5)" }}>{statLabel}</p>
            <p style={{ margin: "8px 0 0", fontFamily: MONO, fontSize: 56, fontWeight: 700, lineHeight: 1, ...goldText }}>{statValue}</p>
            {metaRows && metaRows.length ? (
              <div style={{ margin: "14px auto 0", maxWidth: 420 }}>
                {metaRows.map(([label, value]) => (
                  <div key={label} style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", padding: "3px 0" }}>
                    <span style={{ fontFamily: SANS, fontSize: 12, textTransform: "uppercase", letterSpacing: "0.22em", color: "rgba(255,255,255,0.5)" }}>{label}</span>
                    <span style={{ fontFamily: MONO, fontSize: 15, fontWeight: 600, color: "#ffffff" }}>{value}</span>
                  </div>
                ))}
              </div>
            ) : null}
            <div style={{ ...hairline(280), marginTop: 14 }} />
            {footnote ? (
              <p style={{ margin: "10px auto 0", maxWidth: 560, fontFamily: SANS, fontStyle: "italic", fontSize: 13, lineHeight: 1.4, color: "rgba(255,255,255,0.45)" }}>{footnote}</p>
            ) : null}
          </div>

          {/* footer: date · signature */}
          <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between" }}>
            <div>
              <p style={{ margin: 0, fontFamily: SANS, fontSize: 13, textTransform: "uppercase", letterSpacing: "0.25em", color: "rgba(255,255,255,0.5)" }}>{footerDateLabel}</p>
              <p style={{ margin: "6px 0 0", fontFamily: SANS, fontSize: 19, fontWeight: 600, color: "#ffffff" }}>{footerDate}</p>
            </div>
            <div style={{ textAlign: "center" }}>
              <img
                src="/signature.png" alt="CEO & Founder signature"
                style={{ height: 46, width: "auto", maxWidth: 190, objectFit: "contain", margin: "0 auto", filter: "invert(0.94) brightness(1.05) drop-shadow(0 0 6px rgba(245,224,138,0.35))" }}
              />
              <div style={{ ...hairline(200), marginTop: 6 }} />
              <p style={{ margin: "6px 0 0", fontFamily: SANS, fontSize: 12, textTransform: "uppercase", letterSpacing: "0.25em", color: "rgba(255,255,255,0.5)" }}>CEO &amp; Founder</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export interface CalendarExportProps {
  id: string;
  idCode: string;
  monthLabel: string;
  /** Monday-first calendar cells (null = empty leading/trailing cell) */
  cells: Array<number | null>;
  pnlByDay: Record<number, number>;
  claimedDays: Set<number>;
  presentedLabel: string;
  name: string;
  legendClaimed: string;
}

const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

/** The performance-calendar sheet at a FIXED desktop layout (inline styles only). */
export function CalendarExportSheet({
  id, idCode, monthLabel, cells, pnlByDay, claimedDays, presentedLabel, name, legendClaimed,
}: CalendarExportProps) {
  return (
    <div id={id} style={{ width: EXPORT_W, height: EXPORT_H, background: DARK, padding: 10, boxSizing: "border-box" }}>
      <div style={{ width: "100%", height: "100%", padding: 8, background: GOLD_FRAME, boxSizing: "border-box" }}>
        <div
          style={{
            width: "100%", height: "100%", boxSizing: "border-box", padding: "24px 36px",
            background: DARK, display: "flex", flexDirection: "column", justifyContent: "space-between",
          }}
        >
          {/* header */}
          <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between" }}>
            <img src="/logo.png" alt="InspireTrade" style={{ height: 46, width: "auto", objectFit: "contain" }} />
            <div style={{ textAlign: "right" }}>
              <p style={{ margin: 0, fontFamily: SANS, fontSize: 13, textTransform: "uppercase", letterSpacing: "0.3em", color: "#f5e08a" }}>Calendar ID</p>
              <p style={{ margin: "4px 0 0", fontFamily: MONO, fontSize: 19, fontWeight: 700, color: "#f5e08a", whiteSpace: "nowrap" }}>{idCode}</p>
            </div>
          </div>

          {/* title + weekday grid */}
          <div style={{ margin: "0 auto", width: 720 }}>
            <div style={{ textAlign: "center" }}>
              <p style={{ margin: 0, fontFamily: SANS, fontSize: 14, textTransform: "uppercase", letterSpacing: "0.45em", color: "rgba(245,224,138,0.8)" }}>InspireTrade Performance Calendar</p>
              <h2 style={{ margin: "6px 0 0", fontFamily: SANS, fontSize: 38, fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.14em", ...goldText }}>{monthLabel}</h2>
            </div>
            <div style={{ marginTop: 12, display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 8 }}>
              {WEEKDAYS.map((day) => (
                <div key={day} style={{ textAlign: "center", padding: "2px 0", fontFamily: SANS, fontSize: 13, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.15em", color: "rgba(245,224,138,0.7)" }}>
                  {day}
                </div>
              ))}
              {cells.map((day, index) => {
                if (day === null) return <div key={`empty-${index}`} style={{ borderRadius: 6 }} />;
                const pnl = pnlByDay[day];
                const claimed = claimedDays.has(day);
                const profit = pnl !== undefined && pnl > 0;
                const loss = pnl !== undefined && pnl < 0;
                const color = profit ? "#4ade80" : loss ? "#f87171" : "#f5e08a";
                const bg = pnl !== undefined
                  ? (profit ? "rgba(74,222,128,0.10)" : loss ? "rgba(248,113,113,0.10)" : "rgba(212,175,55,0.10)")
                  : claimed ? "linear-gradient(135deg, #d4af37, #f5e08a)" : "rgba(212,175,55,0.05)";
                const border = pnl !== undefined ? `1px solid ${color}55` : claimed ? "1px solid transparent" : "1px solid rgba(212,175,55,0.15)";
                return (
                  <div
                    key={`day-${day}`}
                    style={{
                      position: "relative", height: 62, borderRadius: 6, border, background: bg, boxSizing: "border-box",
                      display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 3, fontFamily: MONO,
                    }}
                  >
                    <span style={{ fontSize: 13, fontWeight: 700, lineHeight: 1, color: "rgba(255,255,255,0.6)" }}>{day}</span>
                    <span style={{ fontSize: 14, fontWeight: 700, lineHeight: 1, color: pnl !== undefined ? color : "transparent" }}>
                      {pnl !== undefined ? `${pnl > 0 ? "+" : ""}${pnl.toFixed(0)}$` : "·"}
                    </span>
                    {claimed ? (
                      <span style={{ position: "absolute", right: 5, top: 5, fontSize: 9, color: pnl !== undefined ? "#f5e08a" : "rgba(0,0,0,0.55)" }}>◆</span>
                    ) : null}
                  </div>
                );
              })}
            </div>
            {/* legend */}
            <div style={{ marginTop: 10, display: "flex", alignItems: "center", justifyContent: "center", gap: 18, fontFamily: SANS, fontSize: 11, textTransform: "uppercase", letterSpacing: "0.15em", color: "rgba(255,255,255,0.45)" }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <span style={{ width: 11, height: 11, borderRadius: 2, background: "rgba(74,222,128,0.25)", border: "1px solid rgba(74,222,128,0.6)" }} />Profit
              </span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <span style={{ width: 11, height: 11, borderRadius: 2, background: "rgba(248,113,113,0.25)", border: "1px solid rgba(248,113,113,0.6)" }} />Loss
              </span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <span style={{ width: 11, height: 11, borderRadius: 2, background: "linear-gradient(135deg, #d4af37, #f5e08a)" }} />{legendClaimed}
              </span>
            </div>
          </div>

          {/* footer: name · signature */}
          <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 16 }}>
            <div>
              <p style={{ margin: 0, fontFamily: SANS, fontSize: 13, textTransform: "uppercase", letterSpacing: "0.25em", color: "rgba(255,255,255,0.5)", whiteSpace: "nowrap" }}>{presentedLabel}</p>
              <p style={{ margin: "6px 0 0", fontFamily: SERIF, fontStyle: "italic", fontSize: 28, letterSpacing: "0.06em", ...goldText, whiteSpace: "nowrap" }}>{name}</p>
            </div>
            <div style={{ textAlign: "center" }}>
              <img
                src="/signature.png" alt="CEO & Founder signature"
                style={{ height: 46, width: "auto", maxWidth: 190, objectFit: "contain", margin: "0 auto", filter: "invert(0.94) brightness(1.05) drop-shadow(0 0 6px rgba(245,224,138,0.35))" }}
              />
              <div style={{ ...hairline(200), marginTop: 6 }} />
              <p style={{ margin: "6px 0 0", fontFamily: SANS, fontSize: 12, textTransform: "uppercase", letterSpacing: "0.25em", color: "rgba(255,255,255,0.5)" }}>CEO &amp; Founder</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Capture the off-screen export node — identical output on every device. */
export async function captureExportSheet(): Promise<string> {
  const el = document.getElementById("cert-export-node");
  if (!el) throw new Error("export sheet missing");
  const { toPng } = await import("html-to-image");
  return toPng(el, { pixelRatio: 3, cacheBust: true, width: EXPORT_W, height: EXPORT_H });
}

/** PNG download or an EXACT A4-landscape PDF page (297×210 mm). */
export async function saveCapture(dataUrl: string, base: string, format: "png" | "pdf"): Promise<void> {
  if (format === "png") {
    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = `${base}.png`;
    a.click();
    return;
  }
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ orientation: "landscape", unit: "mm", format: [297, 210], compress: true });
  pdf.addImage(dataUrl, "PNG", 0, 0, 297, 210);
  pdf.save(`${base}.pdf`);
}
