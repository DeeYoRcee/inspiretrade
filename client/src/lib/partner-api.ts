/**
 * PHASE 101 — Partner Program client API (Account → Partner section).
 * Thin authedFetch wrappers over /api/referral?action=partner-*. All money
 * facts (balances, commissions, statuses) are server-authoritative — the
 * client only displays them.
 */
import { authedFetch } from "./api";

export interface PartnerChannel {
  platform: string;
  username: string;
  url: string;
  audience: number;
}

export interface PartnerCommissionRow {
  createdAt: number;
  kind: string | null;
  priceUsd: number;
  pct: number;
  amountUsd: number;
  status: "pending" | "available" | "reversed" | "paid";
  currency: string;
}

export interface PartnerWithdrawalRow {
  id: string;
  amount: number;
  method: string;
  methodLabel: string;
  status: "pending" | "paid" | "rejected";
  at: number;
  reviewedAt: number | null;
}

export interface PartnerInfo {
  ok: true;
  status: "pending" | "approved" | "rejected" | "suspended" | null;
  application: {
    name: string;
    country: string;
    channels: PartnerChannel[];
    description: string;
    appliedAt: number;
    reviewedAt: number | null;
    rejectionReason: string | null;
    canReapply: boolean;
  } | null;
  referralCode: string | null;
  referralLink: string | null;
  commissionPct: number;
  stats: { clicks: number; registered: number; purchases: number } | null;
  balances: { pending: number; available: number; paid: number; reversed: number; total: number } | null;
  minWithdrawUsd: number;
  commissions: PartnerCommissionRow[];
  withdrawals: PartnerWithdrawalRow[];
}

export function fetchPartnerInfo() {
  return authedFetch<PartnerInfo>("/api/referral?action=partner-info");
}

export function submitPartnerApplication(payload: {
  name: string;
  country: string;
  description: string;
  channels: PartnerChannel[];
}) {
  return authedFetch<{ ok: true; status: string }>("/api/referral?action=partner-apply", payload);
}

export function requestPartnerWithdrawal(payload: { amount: number; method: string; details: string }) {
  return authedFetch<{ ok: true; request: { id: string } }>("/api/referral?action=partner-withdraw", payload);
}

/** Fire-and-forget click ping for a public ?ref=CODE landing (no auth). */
export function pingPartnerClick(code: string): void {
  try {
    const url = `/api/referral?action=partner-click&code=${encodeURIComponent(code)}`;
    if (typeof navigator !== "undefined" && "sendBeacon" in navigator) {
      navigator.sendBeacon(url);
    } else {
      void fetch(url, { keepalive: true }).catch(() => {});
    }
  } catch {
    // best-effort — a lost click ping never breaks the landing
  }
}
