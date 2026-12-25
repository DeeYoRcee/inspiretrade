/**
 * prop-target — PHASE 92 pure profit-target engine (NO I/O).
 *
 * ONE authoritative source for "what is this account's profit target":
 * every server payload and every UI surface reads the numbers produced here.
 * Nothing computes targets client-side any more.
 *
 * RULES (from the product spec, mapped onto the existing architecture):
 *   · 1-Step  — the stored `rules.profitTargetPct` is the target (never a
 *     global default; sanitizeRules already clamps it 1–100).
 *   · 2-Step  — two phases. Phase 1 = the purchased target (standard: 10%).
 *     Phase 2 = HALF of phase 1 (standard: 10% → 5%), exactly the owner's
 *     rule; custom purchased targets keep the same ×0.5 relation. The target
 *     AMOUNT always bases on the ORIGINAL account balance ($10,000 → phase 2
 *     needs +$500 profit) and phase-2 PROFIT counts from the phase-2 start
 *     balance (recorded at the transition) — the balance to reach is
 *     phaseStartBalance + targetUsd. Drawdown rules stay anchored to the
 *     ORIGINAL starting balance — the phase transition must never weaken a
 *     breach rule.
 *   · Instant — NO challenge target: targetInfo.hasTarget = false (UI shows
 *     "No challenge target"; the stored 100% pseudo-target is never shown).
 *   · Custom  — the exact purchased stored target, any phase logic skipped.
 *   · Funded (passed) — the challenge progress section is replaced by funded
 *     info; no stale challenge target is displayed.
 *   · Target amount  = originalBalance × pct / 100 (never the current balance).
 *   · Progress       = eligible profit / targetAmount (0…1, clamp only for
 *     display; the underlying profit is preserved untouched).
 *   · Drawdown rules stay anchored to the ORIGINAL starting balance — the
 *     phase transition must never weaken a breach rule.
 */

import type { AccountStatus, PropRules } from "./trading-engine";

export type PropPhase = "phase1" | "phase2";
/** standard product: 10% → 5% (custom targets keep the same relation) */
export const PHASE2_FACTOR = 0.5;

export interface TargetAccount {
  kind?: "1step" | "2step" | "instant" | null;
  type?: "DEMO" | "CHALLENGE" | string;
  status: AccountStatus;
  rules?: PropRules | null;
  phase?: PropPhase | null;
  /** balance recorded when the account entered phase 2 (phase-2 profit base) */
  phaseStartBalance?: number | null;
  balance: number;
  startingBalance: number;
}

export interface TargetInfo {
  /** false = display "No challenge target" (instant, funded, broken config) */
  hasTarget: boolean;
  /** "instant" | "funded" | "config" — why there is no target */
  noTargetReason: "instant" | "funded" | "config" | null;
  phase: PropPhase | null;
  /** the governing target percent for the CURRENT phase (0 only if truly 0) */
  targetPct: number | null;
  /** originalBalance × targetPct / 100 — floored to cents */
  targetUsd: number | null;
  /** profitBase (original balance; phase-2 = phaseStartBalance) + targetUsd */
  targetBalance: number | null;
  /** eligible profit for the CURRENT phase (realized, phase-2 aware) */
  eligibleProfit: number;
  /** eligibleProfit / targetUsd — unclamped; UI clamps the BAR, not this */
  progress: number;
  /** display progress clamped 0…1 */
  progressClamped: number;
}

const r2 = (v: number) => Math.round(v * 100) / 100;
const floor2 = (v: number) => Math.floor(v * 100) / 100;

/** phase-2 target percent = phase-1 percent × ½ (10 → 5, custom 7 → 3.5) */
export function phase2TargetPct(phase1Pct: number): number {
  return Math.round(phase1Pct * PHASE2_FACTOR * 100) / 100;
}

/**
 * THE target resolver. `now`-free and pure; `equityExtra` lets callers add
 * floating P/L when the account's evaluation semantics include it (the
 * engine's target check uses equity); default = realized only.
 */
export function targetInfoFor(acc: TargetAccount, equity?: number): TargetInfo {
  const eq = equity != null && Number.isFinite(equity) ? equity : acc.balance;
  const start = Number(acc.startingBalance) || 0;
  const info: TargetInfo = {
    hasTarget: false, noTargetReason: null, phase: acc.phase ?? null,
    targetPct: null, targetUsd: null, targetBalance: null,
    eligibleProfit: r2(eq - start), progress: 0, progressClamped: 0,
  };

  if (acc.type !== "CHALLENGE" || !acc.rules) {
    info.noTargetReason = "config";
    return info;
  }
  if (acc.status === "passed") {
    // FUNDED — the challenge is over; funded info replaces the progress bar
    info.noTargetReason = "funded";
    return info;
  }
  const stored = Number(acc.rules.profitTargetPct);
  if (acc.kind === "instant" || (stored === 100 && acc.rules.maxTradingDays === 365)) {
    // Instant funding — no challenge phase, no target, ever
    info.noTargetReason = "instant";
    return info;
  }
  if (!Number.isFinite(stored) || stored <= 0) {
    info.noTargetReason = "config";
    return info;
  }

  const is2step = acc.kind === "2step";
  const phase: PropPhase = is2step ? (acc.phase === "phase2" ? "phase2" : "phase1") : "phase1";
  // P98.7 — a phase-2 account's STORED target is already the phase-2 value:
  // the P92 transition (transitionToPhase2) writes the halved target into
  // rules.profitTargetPct when the account enters phase 2. Halving it AGAIN
  // here made every real phase-2 account display 2.5% while the engine
  // enforced 5% (test 92.4 had hand-built the only state where the old code
  // was right). The stored value is authoritative in every phase.
  const pct = stored;
  // P98.7 — the target AMOUNT bases on the ORIGINAL balance; the BALANCE the
  // trader must reach = the phase profit base + that amount (phase 2 counts
  // its profit from the phase-2 start balance)
  const phaseBase = is2step && phase === "phase2" && Number(acc.phaseStartBalance) > 0
    ? Number(acc.phaseStartBalance)
    : start;
  const targetUsd = floor2(start * (pct / 100));
  // phase-2 eligible profit counts from the phase-2 start balance
  const eligibleProfit = r2(eq - phaseBase);
  const progress = targetUsd > 0 ? eligibleProfit / targetUsd : 0;

  return {
    hasTarget: true, noTargetReason: null, phase,
    targetPct: pct, targetUsd, targetBalance: r2(phaseBase + targetUsd),
    eligibleProfit, progress,
    progressClamped: Math.min(1, Math.max(0, progress)),
  };
}

export interface Phase2Transition {
  /** account-doc fields to apply INSIDE the evaluation transaction */
  phase: PropPhase;
  phaseStartBalance: number;
  rules: PropRules;
}

/**
 * Pure phase-1 → phase-2 transition (called by the store's evaluation when a
 * 2-Step account reaches its phase-1 target with a flat book). Only the
 * TARGET side changes; drawdown/daily-loss/lot rules pass through untouched.
 */
export function transitionToPhase2(acc: TargetAccount): Phase2Transition | null {
  if (acc.kind !== "2step" || acc.phase === "phase2") return null;
  const stored = Number(acc.rules?.profitTargetPct);
  if (!Number.isFinite(stored) || stored <= 0) return null;
  if (!acc.rules) return null;
  return {
    phase: "phase2",
    phaseStartBalance: r2(Number(acc.balance) || 0),
    rules: { ...acc.rules, profitTargetPct: phase2TargetPct(stored) },
  };
}
