/**
 * Dev-only case/theme harness (never shipped): mounts the REAL
 * CaseOpeningDialog preview (3D container + contains grid) and the Snow
 * backdrop so the visuals can be screenshot-verified without auth.
 * ?stage=preview|show&theme=snow|cr7
 */
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { CaseOpeningDialog } from "@/components/rewards/CaseOpeningDialog";
import { CaseArt } from "@/components/rewards/CaseArt";
import { ThemeBackdrop } from "@/components/layout/ThemeBackdrop";
import { LanguageProvider } from "@/lib/language-context";
import { FRAGMENTS, CASES, type FragmentDef } from "@shared/fragments";
import "../index.css";

const qs = new URLSearchParams(location.search);
const theme = qs.get("theme") || "snow";
document.documentElement.dataset.theme = theme;

function CaseHarness() {
  const [open, setOpen] = useState(true);
  const stage = qs.get("stage") || "preview";
  const caseType = (qs.get("case") || "inspire") as "inspire";
  /* P313 — ?view=tiles renders ONLY the three new CaseArt containers at the
     Rewards-page size (64px) plus a large 128px row, for screenshot checks */
  if (qs.get("view") === "tiles") {
    return (
      <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-10 bg-[#060b14] p-8">
        <div className="flex items-center gap-10">
          {(["inspire", "gold", "trading"] as const).map((t) => (
            <div key={t} className="group/case flex items-center gap-4">
              <div className="relative shrink-0">
                <CaseArt type={t} className="h-16 w-16 transition-transform duration-300 ease-out group-hover/case:-translate-y-1 group-hover/case:-rotate-2" />
              </div>
            </div>
          ))}
        </div>
        <div className="flex items-center gap-10">
          {(["inspire", "gold", "trading"] as const).map((t) => (
            <CaseArt key={t} type={t} className="h-28 w-28" />
          ))}
        </div>
      </div>
    );
  }
  const black = stage === "showblack"
    ? { label: CASES[caseType].blackDrop.label, accountSize: CASES[caseType].blackDrop.accountSize, set: caseType }
    : null;
  const result: FragmentDef | null = stage === "show" ? FRAGMENTS[6] : null; // a covert piece
  return (
    <div className="flex min-h-[100dvh] items-center justify-center p-4">
      <ThemeBackdrop />
      <CaseOpeningDialog
        open={open}
        result={result}
        black={black}
        caseType={caseType}
        onClose={() => setOpen(false)}
        onConfirm={async () => (black ? { black } : { fragment: result })}
      />
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<LanguageProvider><CaseHarness /></LanguageProvider>);
