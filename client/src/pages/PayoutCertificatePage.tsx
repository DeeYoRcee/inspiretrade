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
import { CertificateTemplate } from "@/components/certificate/CertificateTemplate";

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
      {/* PHASE 105 (owner) — the payout certificate renders the EXACT
          achievement-certificate design through the shared CertificateTemplate;
          only the texts differ: PAYOUT CERTIFICATE / Payout Verification /
          PAYOUT AMOUNT / Payout ID / payout date + the payout meta rows and
          footnote inside the info box. The capture pipeline (?dl=png|pdf +
          buttons + Print) is untouched and still targets #payout-cert-sheet. */}
      <CertificateTemplate
        sheetId="payout-cert-sheet"
        headerIdLabel="Payout ID"
        headerId={cert.pid}
        // P112 (owner) — kicker and subtitle removed from the payout sheet
        kicker=""
        title="Payout Certificate"
        subtitle=""
        presentedLabel={t("certificatePresentedTo")}
        name={cert.traderName || name || "Trader"}
        statLabel={paid ? "Payout Amount" : "Approved payout"}
        statValue={
          <>
            ${Number(cert.amountUsd).toFixed(2)}
            <span className="ml-1 align-middle font-serif text-sm tracking-widest sm:text-lg">USD</span>
          </>
        }
        footerDateLabel={t("certificateIssued")}
        footerDate={when.toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" })}
        metaRows={[
          ["Prop account", cert.kindLabel || "Instant"],
          ["Account size", `$${Number(cert.accountSizeUsd).toLocaleString("en-US")}`],
          ["Status", <span style={{ color: statusTone }}>{paid ? "Paid" : "Approved"}</span>],
          ...(cert.reference ? [["Reference", cert.reference] as [string, React.ReactNode]] : []),
        ]}
        footnote={paid
          ? "This payout has been approved and credited to the trader's InspireTrade balance."
          : "The payout has been approved — the credit is being processed."}
      />

      <p className="pt-3 text-center text-[11px] text-muted-foreground">
        A payout certificate is issued only after the payout request has been approved and processed.
      </p>
    </div>
  );
}
