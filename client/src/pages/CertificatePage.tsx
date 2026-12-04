import { useMemo, useRef, useState } from "react";
import { Award, CalendarDays, ChevronLeft, ChevronRight, FileDown, Gem, ImageDown, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { useUserProfile } from "@/hooks/use-premium";
import { useTrades } from "@/hooks/use-trades";
import { useLanguage } from "@/lib/language-context";
import { useEconomy, useClaims } from "@/hooks/use-economy";

const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const MONTHS_EN = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

/** YYYY-MM-DD in Asia/Tashkent — must match the reward claim boundary. */
function tashkentDate(ts: number): string {
  return new Date(ts).toLocaleDateString("sv-SE", { timeZone: "Asia/Tashkent" });
}

type DownloadMode = "cert" | "calendar";
type DownloadFormat = "pdf" | "png";

/**
 * Prop-firm style achievement certificate (A4 landscape) rendered from the
 * user's real journal stats + a monthly performance/reward calendar.
 * "PDF" captures the card with html-to-image and wraps it in a single-page
 * A4-landscape jsPDF document; "PNG" downloads the capture directly. Both run
 * fully client-side (lazy-loaded chunks) — no printing, no server roundtrip.
 */
export default function CertificatePage() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const { toast } = useToast();
  const { data: profile } = useUserProfile();
  const { data: trades } = useTrades();
  const { data: economy } = useEconomy();
  const { data: claims } = useClaims();

  const now = new Date();
  const [calYear, setCalYear] = useState(now.getFullYear());
  const [calMonth, setCalMonth] = useState(now.getMonth()); // 0-11
  const [busy, setBusy] = useState<string | null>(null);
  const certRef = useRef<HTMLDivElement>(null);
  const calendarRef = useRef<HTMLDivElement>(null);

  const stats = useMemo(() => {
    const list = trades || [];
    const wins = list.filter((x) => x.profit > 0).length;
    const netPnl = list.reduce((s, x) => s + x.profit, 0);
    const winRate = list.length ? Math.round((wins / list.length) * 100) : 0;
    const bestDayMap: Record<string, number> = {};
    for (const trade of list) {
      const day = new Date(trade.timestamp).toISOString().slice(0, 10);
      bestDayMap[day] = (bestDayMap[day] || 0) + trade.profit;
    }
    const bestDay = Object.entries(bestDayMap).sort((a, b) => b[1] - a[1])[0];
    return {
      total: list.length,
      wins,
      netPnl,
      winRate,
      bestDayProfit: bestDay ? bestDay[1] : 0,
      bestDayDate: bestDay ? bestDay[0] : null,
    };
  }, [trades]);

  // Days of the selected month on which the user claimed the daily reward.
  const claimedDays = useMemo(() => {
    const set = new Set<number>();
    for (const claim of claims || []) {
      if (!claim?.createdAt) continue;
      const [y, m, d] = tashkentDate(claim.createdAt).split("-").map(Number);
      if (y === calYear && m - 1 === calMonth) set.add(d);
    }
    return set;
  }, [claims, calYear, calMonth]);

  // Real journal PnL per day for the selected month (Tashkent timezone).
  const tradePnlByDay = useMemo(() => {
    const map: Record<number, number> = {};
    for (const trade of trades || []) {
      const [y, m, d] = tashkentDate(trade.timestamp).split("-").map(Number);
      if (y === calYear && m - 1 === calMonth) map[d] = (map[d] || 0) + trade.profit;
    }
    return map;
  }, [trades, calYear, calMonth]);

  const calendarCells = useMemo(() => {
    const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
    // Monday-first weekday index (0 = Monday).
    const firstWeekday = (new Date(calYear, calMonth, 1).getDay() + 6) % 7;
    const cells: (number | null)[] = Array.from({ length: firstWeekday }, () => null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(d);
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [calYear, calMonth]);

  // P90.4 (owner) — the certificate presents the trader's NICKNAME (display
  // name), never the raw @username
  const name =
    profile?.displayName || user?.displayName || user?.email?.split("@")[0] || "Trader";

  const certId = useMemo(() => {
    if (!user) return "INSP-XXXXXXXX";
    const base = `${user.uid}${Date.now()}`;
    let hash = 0;
    for (const c of base) hash = (hash * 31 + c.charCodeAt(0)) >>> 0;
    return `INSP-${hash.toString(36).toUpperCase().slice(0, 8)}`;
  }, [user]);

  const issued = new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" });

  const download = async (mode: DownloadMode, format: DownloadFormat) => {
    const el = mode === "cert" ? certRef.current : calendarRef.current;
    if (!el || busy) return;
    setBusy(`${mode}-${format}`);
    try {
      const [{ toPng }, { jsPDF }] = await Promise.all([
        import("html-to-image"),
        import("jspdf"),
      ]);
      const dataUrl = await toPng(el, { pixelRatio: 4, cacheBust: true });
      const base = mode === "cert" ? `InspireTrade-Certificate-${certId}` : `InspireTrade-Calendar-${certId}-C`;
      if (format === "png") {
        const a = document.createElement("a");
        a.href = dataUrl;
        a.download = `${base}.png`;
        a.click();
      } else {
        // PHASE 104 — the PDF page follows the CAPTURE's real aspect: phones
        // render the sheet taller than A4 (the sheet only locks the 297/210
        // ratio from sm up), and forcing 297×210 squashed/stretched the image
        // and visually cut the footer. The page is now 297mm wide and
        // 297/ratio mm tall — the certificate prints complete at any size.
        const img = new Image();
        const ratio = await new Promise<number>((resolve) => {
          img.onload = () => resolve(img.naturalWidth / Math.max(1, img.naturalHeight));
          img.onerror = () => resolve(297 / 210);
          img.src = dataUrl;
        });
        const pageH = Math.min(400, Math.max(180, 297 / Math.max(0.75, ratio)));
        const pdf = new jsPDF({ orientation: "landscape", unit: "mm", format: [297, pageH], compress: true });
        pdf.addImage(dataUrl, "PNG", 0, 0, 297, pageH);
        pdf.save(`${base}.pdf`);
      }
    } catch {
      toast({ title: t("error"), description: t("certificateNote"), variant: "destructive" });
    } finally {
      setBusy(null);
    }
  };

  const shiftMonth = (delta: number) => {
    const d = new Date(calYear, calMonth + delta, 1);
    setCalYear(d.getFullYear());
    setCalMonth(d.getMonth());
  };

  const downloadButton = (mode: DownloadMode, format: DownloadFormat, label: string, variant: "default" | "outline" = "default") => {
    const key = `${mode}-${format}`;
    return (
      <Button size="lg" variant={variant} disabled={!!busy} onClick={() => download(mode, format)} className="rounded-xl font-semibold">
        {busy === key ? <Loader2 className="mr-2 h-5 w-5 animate-spin" /> : format === "pdf" ? <FileDown className="mr-2 h-5 w-5" /> : <ImageDown className="mr-2 h-5 w-5" />}
        {label}
      </Button>
    );
  };

  return (
    <div className="container mx-auto max-w-5xl space-y-4 p-4 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight sm:text-3xl">
            <Award className="h-6 w-6 text-amber-400" />
            {t("certificate")}
          </h1>
          <p className="text-sm text-muted-foreground">{t("certificateSubtitle")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {downloadButton("cert", "pdf", t("certificateDownload"))}
          {downloadButton("cert", "png", "PNG", "outline")}
        </div>
      </div>

      {/* ============ A4 landscape achievement certificate ============
          PHASE 104 — the sheet only locks the A4 ratio from sm up: on phones
          it grows to its content (the old hard aspect CLIPPED the footer —
          "the bottom of the certificate is missing"), and the PDF page
          follows the capture's real ratio. The gold frame is a static h-full
          wrapper now (absolute inset-0 collapses when the parent stops being
          aspect-locked). Desktop spacing tightened ~28px so the footer keeps
          breathing room above the frame at every width. */}
      <div ref={certRef} className="flex justify-center">
        <div
          className="relative flex w-full max-w-[1000px] flex-col overflow-hidden rounded-sm p-1 sm:aspect-[297/210]"
          style={{
            background: "linear-gradient(135deg, #0a0a0a 0%, #141414 55%, #1a1408 100%)",
          }}
        >
          {/* gold frame */}
          <div className="h-full rounded-sm" style={{ padding: "6px", background: "linear-gradient(120deg, #d4af37, #f5e08a 30%, #a8842a 60%, #f5e08a 85%, #d4af37)" }}>
            <div className="flex h-full w-full flex-col justify-between p-5 sm:p-[26px]" style={{ background: "linear-gradient(135deg, #0a0a0a 0%, #141414 55%, #1a1408 100%)" }}>
              {/* header */}
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <img src="/logo.png" alt="InspireTrade" draggable={false} onDragStart={(e) => e.preventDefault()} onContextMenu={(e) => e.preventDefault()} className="select-none h-9 w-auto object-contain sm:h-11" />
                </div>
                <div className="text-right">
                  <p className="text-[10px] uppercase tracking-[0.3em] text-[#f5e08a]">Certificate ID</p>
                  <p className="font-mono text-sm font-bold text-[#f5e08a]">{certId}</p>
                </div>
              </div>

              {/* title */}
              <div className="text-center">
                <p className="text-[11px] uppercase tracking-[0.45em] text-[#f5e08a]/80">InspireTrade Trading Journal</p>
                <h1
                  className="mt-1 text-3xl font-black uppercase tracking-[0.18em] text-transparent sm:text-5xl"
                  style={{
                    background: "linear-gradient(120deg, #d4af37, #f9ec9f 40%, #d4af37 70%, #f5e08a)",
                    WebkitBackgroundClip: "text",
                    backgroundClip: "text",
                  }}
                >
                  Certificate of Achievement
                </h1>
                <p className="mt-2 text-xs uppercase tracking-[0.25em] text-white/60">Trading Performance Verification</p>
              </div>

              {/* presented to */}
              <div className="text-center">
                <p className="text-[11px] uppercase tracking-[0.3em] text-white/50">{t("certificatePresentedTo")}</p>
                {/* the recipient's name — elegant serif italic in the same
                    gold gradient as the title (system fonts only, no network
                    font downloads) */}
                <p
                  className="mt-1 text-2xl italic text-transparent sm:text-4xl"
                  style={{
                    fontFamily: "Georgia, 'Times New Roman', serif",
                    letterSpacing: "0.06em",
                    background: "linear-gradient(120deg, #d4af37, #f9ec9f 40%, #d4af37 70%, #f5e08a)",
                    WebkitBackgroundClip: "text",
                    backgroundClip: "text",
                  }}
                >
                  {name}
                </p>
                <div className="mx-auto mt-2 h-px w-56" style={{ background: "linear-gradient(90deg, transparent, #d4af37, transparent)" }} />
              </div>

              {/* P98.7 — ONE hero figure replaces the four stat boxes (win
                  rate / total trades / best day are no longer shown on the
                  certificate): a big gold payout-style amount, visually the
                  same language as the payout certificate */}
              <div className="mx-auto w-full max-w-2xl rounded-md border border-[#d4af37]/30 bg-[#d4af37]/5 px-5 py-4 text-center sm:px-6 sm:py-5">
                <p className="text-[10px] uppercase tracking-[0.3em] text-white/50">{t("certNetPnl")}</p>
                <p
                  className="mt-1 font-mono text-3xl font-bold leading-none sm:text-5xl"
                  style={{
                    background: "linear-gradient(120deg, #d4af37, #f9ec9f 40%, #d4af37 70%, #f5e08a)",
                    WebkitBackgroundClip: "text",
                    backgroundClip: "text",
                    color: "transparent",
                  }}
                >
                  {stats.netPnl >= 0 ? "+" : "-"}${Math.abs(stats.netPnl).toFixed(2)}
                </p>
                <div className="mx-auto mt-3 h-px w-56" style={{ background: "linear-gradient(90deg, transparent, #d4af37, transparent)" }} />
              </div>

              {/* footer: date + signature */}
              <div className="flex items-end justify-between">
                <div>
                  <p className="text-[10px] uppercase tracking-[0.25em] text-white/50">{t("certificateIssued")}</p>
                  <p className="text-sm font-semibold text-white">{issued}</p>
                </div>
                <div className="flex items-end gap-10">
                  <div className="text-center">
                    {/* P96 (owner) — the real CEO signature artwork replaces
                        the cursive text rendering */}
                    <img
                      src="/signature.png"
                      alt="DeeYoRcee signature"
                      className="mx-auto h-9 w-auto max-w-[150px] object-contain sm:h-11 sm:max-w-[180px]"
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

      {/* ============ A4 landscape performance / reward calendar ============ */}
      <div>
        <div className="mb-3 flex flex-wrap items-center justify-center gap-2">
          <Button variant="outline" size="sm" className="rounded-full" onClick={() => shiftMonth(-1)} aria-label="Previous month" disabled={!!busy}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="min-w-44 text-center text-sm font-semibold">
            {MONTHS_EN[calMonth]} {calYear}
          </span>
          <Button variant="outline" size="sm" className="rounded-full" onClick={() => shiftMonth(1)} aria-label="Next month" disabled={!!busy}>
            <ChevronRight className="h-4 w-4" />
          </Button>
          <div className="ml-2 flex flex-wrap gap-2">
            <Button size="sm" disabled={!!busy} onClick={() => download("calendar", "pdf")} className="rounded-xl font-semibold">
              {busy === "calendar-pdf" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileDown className="mr-2 h-4 w-4" />}
              {t("calendarDownload")}
            </Button>
            <Button size="sm" variant="outline" disabled={!!busy} onClick={() => download("calendar", "png")} className="rounded-xl font-semibold">
              {busy === "calendar-png" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ImageDown className="mr-2 h-4 w-4" />}
              PNG
            </Button>
          </div>
        </div>

        <div ref={calendarRef} className="flex justify-center">
          <div
            className="relative flex w-full max-w-[1000px] flex-col overflow-hidden rounded-sm p-1 sm:aspect-[297/210]"
            style={{ background: "linear-gradient(135deg, #0a0a0a 0%, #141414 55%, #1a1408 100%)" }}
          >
            <div className="h-full rounded-sm" style={{ padding: "6px", background: "linear-gradient(120deg, #d4af37, #f5e08a 30%, #a8842a 60%, #f5e08a 85%, #d4af37)" }}>
              <div className="flex h-full w-full flex-col justify-between p-5 sm:p-[26px]" style={{ background: "linear-gradient(135deg, #0a0a0a 0%, #141414 55%, #1a1408 100%)" }}>
                {/* header */}
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <img src="/logo.png" alt="InspireTrade" draggable={false} onDragStart={(e) => e.preventDefault()} onContextMenu={(e) => e.preventDefault()} className="select-none h-9 w-auto object-contain sm:h-11" />
                  </div>
                  <div className="text-right">
                    <p className="text-[10px] uppercase tracking-[0.3em] text-[#f5e08a]">Calendar ID</p>
                    <p className="font-mono text-sm font-bold text-[#f5e08a]">{certId}-C</p>
                  </div>
                </div>

                {/* title + weekday grid */}
                <div className="mx-auto w-full max-w-3xl">
                  <div className="text-center">
                    <p className="text-[11px] uppercase tracking-[0.45em] text-[#f5e08a]/80">InspireTrade Performance Calendar</p>
                    <h2
                      className="mt-1 text-2xl font-black uppercase tracking-[0.14em] text-transparent sm:text-3xl"
                      style={{
                        background: "linear-gradient(120deg, #d4af37, #f9ec9f 40%, #d4af37 70%, #f5e08a)",
                        WebkitBackgroundClip: "text",
                        backgroundClip: "text",
                      }}
                    >
                      {MONTHS_EN[calMonth]} {calYear}
                    </h2>
                  </div>

                  <div className="mt-3 grid grid-cols-7 gap-1.5">
                    {WEEKDAYS.map((day) => (
                      <div key={day} className="py-0.5 text-center text-[10px] font-bold uppercase tracking-widest text-[#f5e08a]/70">
                        {day}
                      </div>
                    ))}
                    {calendarCells.map((day, index) => {
                      if (day === null) return <div key={`empty-${index}`} className="rounded-md border border-transparent" />;
                      const pnl = tradePnlByDay[day];
                      const claimed = claimedDays.has(day);
                      const profit = pnl !== undefined && pnl > 0;
                      const loss = pnl !== undefined && pnl < 0;
                      const color = profit ? "#4ade80" : loss ? "#f87171" : "#f5e08a";
                      return (
                        <div
                          key={`day-${day}`}
                          // P84.1 — uniform medium cell size: rows of untraded
                          // days used to collapse into thin pills while traded
                          // rows grew tall; every day now occupies the same box
                          className="relative flex flex-col items-center justify-center gap-1 rounded-md border font-mono"
                          style={{
                            height: 46,
                            padding: "4px 2px",
                            ...(pnl !== undefined
                              ? {
                                  borderColor: `${color}55`,
                                  background: profit ? "rgba(74,222,128,0.10)" : loss ? "rgba(248,113,113,0.10)" : "rgba(212,175,55,0.10)",
                                }
                              : claimed
                                ? { background: "linear-gradient(135deg, #d4af37, #f5e08a)", borderColor: "transparent" }
                                : { borderColor: "rgba(212,175,55,0.15)", background: "rgba(212,175,55,0.05)" }),
                          }}
                        >
                          <span className="text-[10px] font-bold leading-none text-white/60">
                            {day}
                          </span>
                          <span className="text-[10px] font-bold leading-none sm:text-xs" style={{ color: pnl !== undefined ? color : "transparent" }}>
                            {pnl !== undefined ? `${pnl > 0 ? "+" : ""}${pnl.toFixed(0)}$` : "·"}
                          </span>
                          {claimed && <Gem className="absolute right-1 top-1 h-2.5 w-2.5" style={{ color: pnl !== undefined ? "#f5e08a" : "rgba(0,0,0,0.55)" }} />}
                        </div>
                      );
                    })}
                  </div>

                  {/* legend */}
                  <div className="mt-2 flex items-center justify-center gap-4 text-[9px] uppercase tracking-widest text-white/45">
                    <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: "rgba(74,222,128,0.25)", border: "1px solid rgba(74,222,128,0.6)" }} />Profit</span>
                    <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: "rgba(248,113,113,0.25)", border: "1px solid rgba(248,113,113,0.6)" }} />Loss</span>
                    <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: "linear-gradient(135deg, #d4af37, #f5e08a)" }} />{t("calendarLegend")}</span>
                  </div>
                </div>

                {/* footer: name + CEO signature — PHASE 104: the SHORT label
                    ("Presented to") can never wrap under the signature column,
                    and the name now has its own margin — the long label used
                    to wrap onto a second line and "Jonny" printed on top of
                    the trailing "TO" */}
                <div className="flex items-end justify-between gap-4">
                  <div className="min-w-0">
                    <p className="whitespace-nowrap text-[10px] uppercase tracking-[0.25em] text-white/50">{t("certPresentedShort")}</p>
                    <p
                      className="mt-1.5 text-xl italic text-transparent"
                      style={{
                        fontFamily: "Georgia, 'Times New Roman', serif",
                        letterSpacing: "0.06em",
                        background: "linear-gradient(120deg, #d4af37, #f9ec9f 40%, #d4af37 70%, #f5e08a)",
                        WebkitBackgroundClip: "text",
                        backgroundClip: "text",
                      }}
                    >
                      {name}
                    </p>
                  </div>
                  <div className="text-center">
                    {/* P96 (owner) — the real CEO signature artwork replaces
                        the cursive text rendering */}
                    <img
                      src="/signature.png"
                      alt="DeeYoRcee signature"
                      className="mx-auto h-9 w-auto max-w-[150px] object-contain sm:h-11 sm:max-w-[180px]"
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

      <p className="text-center text-xs text-muted-foreground">{t("certificateNote")}</p>
      <p className="text-center text-xs text-muted-foreground">{t("certCalendarSubtitle")}</p>
    </div>
  );
}
