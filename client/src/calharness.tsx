/**
 * cal-harness (P309, dev-only, NOT routed) — renders the real Trade Calendar
 * header (title + Monthly/Weekly FlowGroup + Weekly/Monthly PnL) on the same
 * dark dashboard background, with the ALL/FOREX/CRYPTO row above it as the
 * in-site reference so the two pill groups can be compared side by side.
 * Same pattern as gw-harness.html / frag-harness.html.
 */
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { CalendarDays } from "lucide-react";
import { FlowGroup } from "@/components/ui/flow-tabs";
import "./index.css";

function Harness() {
  const [category, setCategory] = useState<"ALL" | "FOREX" | "CRYPTO">("ALL");
  const [calendarView, setCalendarView] = useState<"monthly" | "weekly">("monthly");
  return (
    <div className="min-h-screen bg-[#0b0e13] px-6 py-8 text-white">
      {/* reference row — the existing top toggle the owner wants matched */}
      <div className="mb-8 flex items-center justify-between">
        <h2 className="text-2xl font-bold text-gradient">Overview</h2>
        <FlowGroup
          className="origin-right scale-[0.85] sm:scale-100"
          items={[{ id: "ALL", label: "ALL" }, { id: "FOREX", label: "FOREX" }, { id: "CRYPTO", label: "CRYPTO" }]}
          value={category}
          onChange={(v) => setCategory(v)}
        />
      </div>

      {/* the real Trade Calendar header — exactly as Dashboard renders it */}
      <div className="mx-auto max-w-6xl rounded-2xl border border-white/5">
        <div className="flex flex-col gap-4 border-b border-white/[0.07] pb-4 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex items-center gap-2 text-white">
            <CalendarDays className="h-5 w-5 text-sky-300" />
            <span className="text-xl font-bold">Trade Calendar</span>
          </div>
          <div className="flex flex-wrap items-center gap-3 sm:gap-5">
            <FlowGroup
              items={[
                { id: "monthly" as const, label: "Monthly" },
                { id: "weekly" as const, label: "Weekly" },
              ]}
              value={calendarView}
              onChange={(v) => setCalendarView(v)}
              itemClassName="px-3.5 py-1.5"
            />
            <div className="flex min-w-0 flex-1 gap-3 sm:flex-none sm:gap-5">
              <div className="min-w-0">
                <p className="text-[10px] font-medium text-white/45 sm:text-xs">Weekly PnL</p>
                <p className="whitespace-nowrap text-sm font-bold tabular-nums text-rose-400 sm:text-base">-$3,098.75</p>
              </div>
              <div className="min-w-0">
                <p className="text-[10px] font-medium text-white/45 sm:text-xs">Monthly PnL</p>
                <p className="whitespace-nowrap text-sm font-bold tabular-nums text-emerald-400 sm:text-base">+$67,931.51</p>
              </div>
            </div>
          </div>
        </div>
        <div className="p-5 text-xs text-white/40">calendar grid body (reference spacing only)</div>
      </div>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Harness />);
