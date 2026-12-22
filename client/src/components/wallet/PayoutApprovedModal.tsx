/**
 * PHASE 99.4 — payout-approved announcement ("level-up" style).
 *
 * When the owner approves a payout, the admin surface already writes
 * `notifications/{uid}/payout_{pid}_approve` (RTDB) AND issues the payout
 * certificate. This component closes the last gap: the TRADER sees the
 * celebration — on next visit or live while on the site — with one-click
 * PNG/PDF download of the certificate and a link to the full page.
 *
 * Acknowledgement is server-side truth: the modal marks `certSeenAt` (+readAt)
 * on the notification itself, so it shows exactly ONCE per approval across
 * devices. Dismissed certificates are still reachable from the bell, the
 * Wallet page and /certificate/payout/:pid.
 */
import { useEffect, useState } from "react";
import { useAuth } from "@/hooks/use-auth";
import { subscribeNotificationCenter, getNotifItems, type NotifItem } from "@/lib/notification-center";
import { ref as dbRef, update as dbUpdate } from "firebase/database";
import { db } from "@/lib/firebase";
import { Trophy, FileDown, ImageIcon, X } from "lucide-react";

const GOLD = { backgroundImage: "linear-gradient(100deg,#d4af37 0%,#f9ec9f 45%,#f5e08a 100%)", WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" } as const;

/** `payout_{pid}_approve` → pid (the admin writes the pid into the id). */
function pidOf(n: NotifItem): string | null {
  const m = /^payout_(.+?)_(approve|paid|rejected)$/.exec(n.id);
  return m ? m[1] : null;
}

function amountOf(n: NotifItem): string | null {
  const m = /\$([\d,]+(?:\.\d{1,2})?)/.exec(n.title || n.body || "");
  return m ? m[1].replace(/,/g, "") : null;
}

export function PayoutApprovedModal() {
  const { user } = useAuth();
  const [, setTick] = useState(0);
  useEffect(() => subscribeNotificationCenter(() => setTick((x) => x + 1)), []);

  const pending: { notif: NotifItem; pid: string } | null = (() => {
    if (!user?.uid) return null;
    const items = getNotifItems(200).filter((n) =>
      n.category === "payout"
      && n.source === "synced"
      && String(n.title || "").startsWith("Payout approved")
      && (n as { certSeenAt?: number | null }).certSeenAt == null,
    );
    const newest = items.sort((a, b) => b.at - a.at)[0];
    const pid = newest ? pidOf(newest) : null;
    return newest && pid ? { notif: newest, pid } : null;
  })();

  const dismiss = async () => {
    if (!pending || !user?.uid) return;
    // server-side ack — the announcement never re-fires for THIS approval
    // (client localStorage is never the source of truth)
    try {
      await dbUpdate(dbRef(db, `notifications/${user.uid}/${pending.notif.id}`), { certSeenAt: Date.now(), readAt: Date.now() });
    } catch { /* best-effort — the modal is dismissable by navigation anyway */ }
  };

  if (!pending) return null;
  const amount = amountOf(pending.notif);
  const certUrl = `/certificate/payout/${encodeURIComponent(pending.pid)}`;

  return (
    <div className="fixed inset-0 z-[120] grid place-items-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-label="Payout approved">
      <div
        className="relative w-full max-w-sm overflow-hidden rounded-2xl p-[2px]"
        style={{ background: "linear-gradient(120deg,#b8912c,#f3dd82 30%,#c9a53a 55%,#f9ec9f 80%,#b8912c)" }}
      >
        <div className="relative rounded-[14px] px-6 py-7 text-center" style={{ background: "radial-gradient(120% 90% at 50% 0%,#141a22 0%,#0b0d10 70%)" }}>
          <button
            onClick={() => void dismiss()}
            className="absolute right-3 top-3 rounded-full border border-slate-700/70 p-1 text-slate-400 hover:text-foreground"
            aria-label="Dismiss"
          >
            <X className="h-3.5 w-3.5" />
          </button>
          <div className="mx-auto grid h-14 w-14 place-items-center rounded-full" style={{ background: "radial-gradient(60% 60% at 50% 40%,#f9ec9f,#b8912c)" }}>
            <Trophy className="h-7 w-7 text-[#0b0d10]" />
          </div>
          <p className="mt-3 text-[9px] uppercase tracking-[0.35em] text-amber-200/70">InspireTrade</p>
          <h2 className="mt-1 font-serif text-xl font-bold" style={GOLD}>Payout approved!</h2>
          <p className="mt-2 text-sm text-slate-300">
            Your payout request{amount ? <span className="font-bold text-amber-200"> ${amount}</span> : null} was approved by the operator — your payout certificate is ready.
          </p>
          <p className="mt-1 text-[11px] text-slate-500">Download it as an image or a PDF — and keep it safe.</p>
          <div className="mt-5 grid grid-cols-2 gap-2">
            <a
              href={`${certUrl}?dl=png`}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold text-black hover:brightness-110"
              style={{ background: "linear-gradient(100deg,#d4af37,#f5e08a)" }}
            >
              <ImageIcon className="h-3.5 w-3.5" /> Download PNG
            </a>
            <a
              href={`${certUrl}?dl=pdf`}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold text-black hover:brightness-110"
              style={{ background: "linear-gradient(100deg,#d4af37,#f5e08a)" }}
            >
              <FileDown className="h-3.5 w-3.5" /> Download PDF
            </a>
          </div>
          <div className="mt-2 flex items-center justify-center gap-3 text-[11px]">
            <a href={certUrl} className="text-amber-200/90 underline-offset-2 hover:underline">View certificate</a>
            <span className="text-slate-600">·</span>
            <button onClick={() => void dismiss()} className="text-slate-400 hover:text-foreground">Maybe later</button>
          </div>
        </div>
      </div>
    </div>
  );
}
