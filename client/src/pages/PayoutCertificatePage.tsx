/**
 * PayoutCertificatePage — PHASE 93, reworked in PHASE 98.7. The payout
 * certificate is ISSUED when the owner approves the payout (the server
 * derives certificates from the payout ledger — approved|paid only), so this
 * page always shows a completed/approved payout, never a bare request.
 * SAME visual language as the achievement certificate (A4 landscape, gold
 * gradient, serif). The payout amount is the hero; trader stats are
 * deliberately NOT shown here. A Back control exists — the old page trapped
 * the viewer (no way out).
 */
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useRoute, Link } from "wouter";
import { propApi, tradingApi } from "@/lib/trading-api";
import { useLanguage } from "@/lib/language-context";
import { Loader2, Printer, ChevronLeft, FileDown, ImageIcon } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

/** P99.4 — PNG/PDF download for the payout certificate (the achievement
 *  certificate's proven html-to-image + jsPDF pipeline, same capture options).
 *  `?dl=png|pdf` (hash or search query) auto-triggers the download once the
 *  sheet is rendered — this is how the approval announcement's download
 *  buttons deliver the file in one click. */
export default function PayoutCertificatePage() {
  const [match, params] = useRoute("/certificate/payout/:pid");
  const pid = params?.pid;
  const queryStr = window.location.hash.split("?")[1] || window.location.search;
  const urlQ = new URLSearchParams(queryStr);
  const aid = urlQ.get("aid") || "";
  const dl = (urlQ.get("dl") || "").toLowerCase();
  const { toast } = useToast();
  const { t } = useLanguage();
  // P99.1 — resilient lookup: the deep link does not always carry ?aid= (copy/
  // paste, notification share). When it is missing, scan the trader's own
  // accounts and locate the payout by pid before declaring it missing.
  const q = useQuery({
    queryKey: ["pf-payout-cert", aid, pid],
    queryFn: async () => {
      if (aid) return propApi.payoutSummary(aid);
      const accounts = await tradingApi.getAccounts();
      for (const acc of accounts.slice(0, 12)) {
        try {
          const s = await propApi.payoutSummary(acc.id);
          if (s.certificates?.[pid || ""] || s.history?.some((h: any) => h.id === pid)) return s;
        } catch { /* account without a payout surface — keep scanning */ }
      }
      return null;
    },
    enabled: !!pid && match,
    staleTime: 10_000,
  });
  const [name, setName] = useState("");
  useEffect(() => { try { const u = JSON.parse(localStorage.getItem("it_user") || "null"); setName(u?.displayName || u?.name || ""); } catch { /* noop */ } }, []);
  const cert = pid ? q.data?.certificates?.[pid] : null;
  // the ledger row for this pid (any status) — lets us say WHY there is no
  // certificate instead of a bare "not found" (P99.1)
  const ledgerRow = pid ? q.data?.history?.find((h: any) => h.id === pid) : null;

  // ---- P99.4 PNG/PDF download (shared pipeline with the achievement cert) --
  const [busyDl, setBusyDl] = useState<string | null>(null);
  const dlFired = useRef(false);
  const captureSheet = async (): Promise<string | null> => {
    const el = document.getElementById("payout-cert-sheet");
    if (!el) return null;
    const [{ toPng }] = await Promise.all([import("html-to-image")]);
    return toPng(el, { pixelRatio: 4, cacheBust: true });
  };
  const download = async (format: "png" | "pdf") => {
    if (busyDl) return;
    setBusyDl(format);
    try {
      const dataUrl = await captureSheet();
      if (!dataUrl) throw new Error("sheet missing");
      const base = `InspireTrade-Payout-Certificate-${pid || "payout"}`;
      if (format === "png") {
        const a = document.createElement("a");
        a.href = dataUrl;
        a.download = `${base}.png`;
        a.click();
      } else {
        const { jsPDF } = await import("jspdf");
        // PHASE 104 — the PDF page follows the capture's real aspect (the
        // sheet locks 297/210 only from sm up; phone captures are taller and
        // used to be squashed onto A4, cutting the footer)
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
      toast({ title: "Download failed", description: "The certificate could not be captured — try the Print / PDF button.", variant: "destructive" });
    } finally {
      setBusyDl(null);
    }
  };
  // ?dl=png|pdf — the announcement modal's deep link: fire once after render
  useEffect(() => {
    if (!cert || !dl || dlFired.current) return;
    if (dl !== "png" && dl !== "pdf") return;
    dlFired.current = true;
    const t = setTimeout(() => { void download(dl); }, 350);
    try { history.replaceState(null, "", window.location.pathname + (window.location.hash.split("?")[0] || "")); } catch { /* noop */ }
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cert, dl]);

  if (!match) return null;
  if (q.isLoading) return <div className="grid min-h-[60vh] place-items-center"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>;
  if (!cert) {
    // P99.1 — speak the truth about the payout state when we can see it
    let why = "A payout certificate is issued here once the payout request has been approved.";
    if (ledgerRow) {
      const st = String(ledgerRow.status || "");
      if (st === "pending" || st === "requested") why = `This payout request ($${Number(ledgerRow.amountUsd).toFixed(2)}) has been received and is awaiting operator review — the certificate appears here as soon as it is approved.`;
      else if (st === "rejected") why = "This payout request was rejected — rejected requests do not receive a certificate.";
      else why = "This payout exists but has not reached an approved state yet.";
    } else if (q.isFetched && !q.data) {
      why = "This payout was not found on your accounts — check the link or open the Prop Firm Hub.";
    }
    return (
      <div className="mx-auto max-w-xl p-8 text-center">
        <h1 className="text-lg font-semibold">Certificate not found</h1>
        <p className="mt-2 text-sm text-muted-foreground">{why}</p>
        <Link href="/prop-firm" className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-border/60 px-3 py-1.5 text-xs text-foreground/80 hover:border-primary/50">
          <ChevronLeft className="h-3.5 w-3.5" /> Back to Prop Firm Hub
        </Link>
      </div>
    );
  }
  const when = new Date(cert.createdAt);
  const paid = cert.status === "Paid";
  const statusTone = paid ? "#34d399" : "#f5c451";
  const gold = { backgroundImage: "linear-gradient(100deg,#d4af37 0%,#f9ec9f 45%,#f5e08a 100%)", WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" } as const;

  return (
    <div className="mx-auto w-full max-w-4xl p-3 sm:p-6" style={{ background: "#0b0d10" }}>
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
        <Link href="/prop-firm" className="inline-flex items-center gap-1.5 rounded-full border border-border/60 px-3 py-1.5 text-xs text-foreground/80 hover:border-primary/50">
          <ChevronLeft className="h-3.5 w-3.5" /> Back
        </Link>
        <h2 className="text-sm font-semibold text-foreground/80">Payout Certificate</h2>
        <div className="flex items-center gap-1.5">
          {/* P99.4 — one-click PNG / PDF (the Print fallback stays) */}
          <button onClick={() => void download("png")} disabled={busyDl === "png"} className="inline-flex items-center gap-1.5 rounded-full border border-border/60 px-3 py-1.5 text-xs text-foreground/80 hover:border-primary/50 disabled:opacity-50">
            {busyDl === "png" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ImageIcon className="h-3.5 w-3.5" />} PNG
          </button>
          <button onClick={() => void download("pdf")} disabled={busyDl === "pdf"} className="inline-flex items-center gap-1.5 rounded-full border border-border/60 px-3 py-1.5 text-xs text-foreground/80 hover:border-primary/50 disabled:opacity-50">
            {busyDl === "pdf" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileDown className="h-3.5 w-3.5" />} PDF
          </button>
          <button onClick={() => window.print()} className="inline-flex items-center gap-1.5 rounded-full border border-border/60 px-3 py-1.5 text-xs text-foreground/80 hover:border-primary/50">
            <Printer className="h-3.5 w-3.5" /> Print / PDF
          </button>
        </div>
      </div>
      <div
        id="payout-cert-sheet"
        className="relative mx-auto w-full overflow-hidden rounded-lg p-[3px] sm:aspect-[1.414/1]"
        style={{ background: "linear-gradient(120deg,#b8912c,#f3dd82 30%,#c9a53a 55%,#f9ec9f 80%,#b8912c)" }}
      >
        {/* PHASE 104 — the sheet grows with its content on phones instead of
            clipping the footer (the ratio locks from sm up) */}
        <div className="flex min-h-[220px] w-full flex-col items-center justify-between rounded-[5px] px-[5%] py-[4%] text-center sm:h-full sm:min-h-0" style={{ background: "radial-gradient(120% 90% at 50% 0%,#141a22 0%,#0b0d10 70%)" }}>
          <div>
            <p className="text-[9px] uppercase tracking-[0.35em] text-amber-200/70 sm:text-[11px]">InspireTrade</p>
            <h1 className="mt-[2%] font-serif text-xl font-bold sm:text-3xl" style={gold}>Payout Certificate</h1>
            <p className="mt-[1%] text-[8px] italic text-foreground/60 sm:text-[11px]">This certificate is proudly presented to</p>
            <p className="mt-[1%] font-serif text-xl italic sm:text-3xl" style={{ ...gold, letterSpacing: "0.06em" }}>{cert.traderName || name || "Trader"}</p>
          </div>
          {/* P98.7 — the PAYOUT AMOUNT is the hero: one big gold figure instead
              of trader-stat boxes (win rate / trades / best day are not shown
              on payout certificates) */}
          <div className="w-full">
            <p className="text-[8px] uppercase tracking-[0.3em] text-foreground/50 sm:text-[10px]">{paid ? "Payout amount" : "Approved payout"}</p>
            <p className="mt-[1%] font-mono text-3xl font-bold leading-none sm:text-5xl" style={gold}>
              ${Number(cert.amountUsd).toFixed(2)}
              <span className="ml-1 align-middle font-serif text-sm tracking-widest sm:text-lg">USD</span>
            </p>
            <div className="mx-auto mt-[2%] h-px w-[70%]" style={{ background: "linear-gradient(90deg,transparent,#d4af3777,transparent)" }} />
            <div className="mx-auto mt-[2%] grid max-w-md grid-cols-2 gap-x-[6%] gap-y-[1%] text-[8px] sm:text-[10px]">
              {([
                ["Prop account", cert.kindLabel],
                ["Account size", `$${Number(cert.accountSizeUsd).toLocaleString("en-US")}`],
                ["Payout ID", cert.pid],
                ["Date", when.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })],
              ] as Array<[string, any]>).map(([k, v]) => (
                <div key={k} className="flex items-center justify-between gap-2 border-b border-border/40 py-[2%]">
                  <span className="text-foreground/50">{k}</span>
                  <span className="text-right text-foreground/90">{v}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="flex w-full items-end justify-between text-[8px] sm:text-[10px]">
            <div className="text-left">
              <p className="font-bold" style={{ color: statusTone }}>Status: {paid ? "Paid" : "Approved"}</p>
              {paid
                ? <p className="text-foreground/50">The payout has been approved and credited to the trader's InspireTrade balance.</p>
                : <p className="text-foreground/50">The payout has been approved — the credit is being processed.</p>}
              {cert.reference && <p className="text-foreground/50">Reference: {cert.reference}</p>}
            </div>
            <div className="text-right text-foreground/40">
              {/* P96 — CEO signature artwork (same asset as the other certificates) */}
              <img
                src="/signature.png"
                alt="DeeYoRcee signature"
                className="ml-auto mb-1 h-8 w-auto max-w-[140px] object-contain"
                style={{ filter: "invert(0.94) brightness(1.05) drop-shadow(0 0 5px rgba(245,224,138,0.3))" }}
              />
              <p className="font-serif italic text-amber-200/80">InspireTrade</p>
              <p>{t("certificateSubtitle")}</p>
            </div>
          </div>
        </div>
      </div>
      <p className="pt-3 text-center text-[11px] text-muted-foreground">
        A payout certificate is issued only after the payout request has been approved and processed.
      </p>
    </div>
  );
}
