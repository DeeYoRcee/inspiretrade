/**
 * mail — PHASE 93 payout email layer.
 *
 * No SMTP/provider credentials exist in this deployment yet, so delivery is
 * HONEST by design: every mail is persisted first in the RTDB outbox
 * (`mailOutbox/{mid}`) and a provider attempt (Resend REST API when
 * RESEND_API_KEY is configured) flips it to "sent"; without a provider the
 * row stays "queued" and is retryable (delivery attempt recorded per try).
 * NOTHING here can throw into the caller: an email failure must never fail
 * or duplicate the payout request it belongs to (idempotent by `mid`).
 */
import { rtdb, firestore } from "./firebase";

export type MailKind = "payout_request_received" | "payout_approved" | "payout_rejected" | "payout_paid";

export interface PayoutMailData {
  uid: string;
  pid: string;
  kindLabel: string;   // "1-Step" | "2-Step" | "Instant" | …
  accountSizeUsd: number;
  amountUsd: number;
  reference: string | null;
  status: "Pending" | "Approved" | "Rejected" | "Paid";
  createdAt: number;
}

const money = (v: number) => `$${v.toFixed(2)}`;

function render(kind: MailKind, d: PayoutMailData, name: string, email: string) {
  const when = new Date(d.createdAt).toUTCString();
  const rows: Array<[string, string]> = [
    ["Trader", name],
    ["Prop account type", d.kindLabel],
    ["Account size", money(d.accountSizeUsd)],
    ["Requested amount", money(d.amountUsd)],
    ["Currency", "USD"],
    ["Request ID", d.pid],
    ["Submitted", when],
    ["Status", d.status],
  ];
  const titles: Record<MailKind, string> = {
    payout_request_received: "Your payout request has been received.",
    payout_approved: "Your payout request has been approved.",
    payout_rejected: "Your payout request has been rejected.",
    payout_paid: "Your payout has been sent.",
  };
  const notes: Record<MailKind, string> = {
    payout_request_received: "We have received your payout request and it is awaiting processing. You do NOT need to do anything — this email confirms receipt only; the money has not been transferred yet.",
    payout_approved: "Your payout request was approved and is now queued for transfer processing.",
    payout_rejected: `Your payout request was rejected and the reserved profit has been released back to your account.${d.reference ? ` Note: ${d.reference}` : ""}`,
    payout_paid: `Your payout has been transferred.${d.reference ? ` Transaction reference: ${d.reference}.` : ""}`,
  };
  const subject = titles[kind];
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;background:#0b0f14;color:#e8eef5;border:1px solid #1d2733;border-radius:14px;overflow:hidden">
  <div style="background:linear-gradient(90deg,#1a2b1f,#0b0f14);padding:20px 24px;border-bottom:1px solid #1d2733">
    <h1 style="margin:0;font-size:19px;color:#7be495">InspireTrade — Payout</h1>
  </div>
  <div style="padding:22px 24px">
    <p style="margin:0 0 14px;font-size:15px;line-height:1.5">${titles[kind]}</p>
    <p style="margin:0 0 18px;font-size:13px;line-height:1.6;color:#9fb0c3">${notes[kind]}</p>
    <table style="width:100%;border-collapse:collapse;font-size:13px">
      ${rows.map(([k, v]) => `<tr><td style="padding:7px 0;color:#9fb0c3;border-bottom:1px solid #141c26">${k}</td><td style="padding:7px 0;text-align:right;font-weight:bold;border-bottom:1px solid #141c26">${v}</td></tr>`).join("")}
    </table>
    <p style="margin:18px 0 0;font-size:11px;color:#5b6b7d">This is an automated message from InspireTrade. Reference: ${d.pid}</p>
  </div>
</div>`;
  return { to: email, subject, html };
}

/** queue + best-effort deliver; NEVER throws (callers fire-and-forget) */
export async function sendPayoutEmail(kind: MailKind, d: PayoutMailData, name: string, email: string): Promise<void> {
  try {
    // resolve identity from Firebase Auth when the caller did not supply it
    if (!email || !name || name === "Trader") {
      const doc = await firestore().collection("users").doc(d.uid).get().catch(() => null);
      const prof = (doc?.data() || {}) as Record<string, any>;
      const em = prof.email || prof.profile?.email || prof.contactEmail || "";
      const nm = prof.displayName || prof.profile?.displayName || prof.name || "";
      email = email || em; name = (!name || name === "Trader") ? (nm || "Trader") : name;
    }
    if (!email) { // no address on file — persist an unsendable queued row (visible + retryable)
      await rtdb().ref(`mailOutbox/pm-${d.pid}-${kind}`).update({ status: "queued", lastError: "no email on file", uid: d.uid, pid: d.pid, kind, updatedAt: Date.now() }).catch(() => {});
      return;
    }
    const mid = `pm-${d.pid}-${kind}`;
    const ref = rtdb().ref(`mailOutbox/${mid}`);
    const rendered = render(kind, d, name, email);
    const row = { mid, kind, ...d, traderName: name, ...rendered, status: "queued", tries: 0, lastError: null, updatedAt: Date.now() };
    await ref.set(row); // idempotent write (same mid → same row)
    const key = process.env.RESEND_API_KEY;
    if (!key) return; // stays queued/retryable — no provider configured yet
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: process.env.MAIL_FROM || "InspireTrade <noreply@inspiretrade.site>", to: [email], subject: rendered.subject, html: rendered.html }),
      });
      if (res.ok) await ref.update({ status: "sent", sentAt: Date.now(), tries: 1 });
      else await ref.update({ status: "failed", tries: 1, lastError: `HTTP ${res.status}`, updatedAt: Date.now() });
    } catch (e: any) {
      await ref.update({ status: "failed", tries: 1, lastError: String(e?.message || e).slice(0, 200), updatedAt: Date.now() }).catch(() => {});
    }
  } catch {
    // swallow — email must never break the payout flow
  }
}
