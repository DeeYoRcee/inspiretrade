/**
 * Dev-only certificate rig (never shipped — the production build inputs
 * index.html only): mounts the REAL shared CertificateTemplate with the two
 * production prop sets side by side — the achievement certificate (real
 * dashboard stats mocked) and the payout certificate (the P105 texts, mock
 * payout $161.50 / Wec8EMbSWHhyTMSTdm6C / Instant / $200,000 / Paid) — so a
 * headless browser can verify the payout sheet is EXACTLY the achievement
 * design with only the texts different, at desktop and phone widths.
 */
import { createRoot } from "react-dom/client";
import { CertificateTemplate } from "@/components/certificate/CertificateTemplate";
import "./index.css";

const GOLD = "linear-gradient(120deg, #d4af37, #f9ec9f 40%, #d4af37 70%, #f5e08a)";

function Achievement() {
  return (
    <CertificateTemplate
      sheetId="achievement-cert-sheet"
      headerIdLabel="Certificate ID"
      headerId="INSP-7F3K9Q2M"
      kicker="InspireTrade Trading Journal"
      title="Certificate of Achievement"
      subtitle="Trading Performance Verification"
      presentedLabel="This certificate is proudly presented to"
      name="Jonny"
      statLabel="Net P&L"
      statValue="+$2052.38"
      footerDateLabel="Date of Issue"
      footerDate="04 December 2026"
    />
  );
}

function Payout() {
  return (
    <CertificateTemplate
      sheetId="payout-cert-sheet"
      headerIdLabel="Payout ID"
      headerId="Wec8EMbSWHhyTMSTdm6C"
      kicker="InspireTrade Trading Journal"
      title="Payout Certificate"
      subtitle="Payout Verification"
      presentedLabel="This certificate is proudly presented to"
      name="Jonny"
      statLabel="Payout Amount"
      statValue={
        <>
          ${Number(161.5).toFixed(2)}
          <span className="ml-1 align-middle font-serif text-sm tracking-widest sm:text-lg">USD</span>
        </>
      }
      footerDateLabel="Date of Issue"
      footerDate="04 December 2026"
      metaRows={[
        ["Prop account", "Instant"],
        ["Account size", `$${Number(200000).toLocaleString("en-US")}`],
        ["Status", <span style={{ color: "#34d399" }}>Paid</span>],
      ]}
      footnote="This payout has been approved and credited to the trader's InspireTrade balance."
    />
  );
}

function Rig() {
  return (
    <div className="min-h-screen w-full bg-[#0b0d10] p-4" style={{ colorScheme: "dark" }}>
      <p className="mb-2 text-xs text-slate-400">ACHIEVEMENT (reference)</p>
      <Achievement />
      <p className="mb-2 mt-8 text-xs text-slate-400">PAYOUT (P105 — must match the reference exactly, texts only)</p>
      <Payout />
      <div className="mx-auto mt-6 max-w-[1000px] rounded border border-slate-800 p-2" style={{ background: GOLD, WebkitBackgroundClip: "padding-box" }}>
        <span className="text-[10px] text-black">gold reference strip</span>
      </div>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Rig />);
