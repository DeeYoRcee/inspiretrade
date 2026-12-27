import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BadgeCheck, Gift, RefreshCw } from "lucide-react";
import { authedFetch } from "@/lib/api";

/* P258 — Christmas Giveaway admin card: entrants, eligibility, deadline
   configuration (exact cutoff + timezone label), close-entries toggle, the
   ONE random draw (server-side crypto), winner review → approve → grant via
   the existing provisioning system, and the full audit history. */

interface AdminDrawWinner { uid: string; username: string | null; prizeSize: number; prizeLabel: string }
interface AdminState {
  ok: boolean;
  config: { deadlineMs: number; tzLabel: string; closed: boolean; drawn: boolean; granted: boolean; entries: number };
  entrantCount: number;
  eligibleCount: number | null;
  entrants: { uid: string; username: string | null; emailVerified: boolean; enteredAt: number }[];
  draw: { status: string; winners: AdminDrawWinner[]; eligibleCount: number; seedHash: string; createdAt: number; audit: any[] } | null;
  needResolution?: boolean;
  message?: string;
}

function fmt(ms: number) {
  return new Date(ms).toLocaleString();
}

export function GiveawayAdminCard() {
  const qc = useQueryClient();
  const { data, refetch, isFetching } = useQuery<AdminState | null>({
    queryKey: ["giveaway-admin"],
    queryFn: async () => authedFetch("/api/admin?action=giveaway", { op: "status" }),
  });
  const [deadline, setDeadline] = useState("");
  const [tz, setTz] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    if (data?.config && !deadline) {
      // datetime-local needs local time; the value converts back to an absolute ms on save
      const d = new Date(data.config.deadlineMs);
      const pad = (n: number) => String(n).padStart(2, "0");
      setDeadline(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`);
      setTz(data.config.tzLabel || "UTC");
    }
  }, [data?.config]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (op: string, extra?: any) => {
    setBusy(op);
    setNote(null);
    try {
      const r = await authedFetch("/api/admin?action=giveaway", { op, ...extra });
      if (r?.needResolution) setNote(r.message);
      else if (r?.ok === false) setNote(r.message || r.error);
      else setNote(op === "draw" ? "Draw complete — review the proposed winners." : op === "approve" ? "Draw approved — accounts can be granted." : op === "grant" ? `Grant run finished (${r?.granted ?? 0} accounts).` : "Saved.");
      await qc.invalidateQueries({ queryKey: ["giveaway-admin"] });
    } catch (e: any) {
      setNote(e?.message || "Request failed");
    } finally {
      setBusy(null);
    }
  };

  const cfg = data?.config;
  const draw = data?.draw;

  return (
    <Card className="glass-panel border-emerald-500/30">
      <CardHeader className="flex flex-row items-center justify-between pb-3">
        <CardTitle className="flex items-center gap-2 text-lg text-emerald-300"><Gift className="h-5 w-5" /> Christmas Giveaway 2026</CardTitle>
        <Button size="sm" variant="ghost" className="h-7 rounded-lg px-2" onClick={() => void refetch()}>
          <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
        </Button>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3">
            <p className="text-xs text-muted-foreground">Entrants</p>
            <p className="mt-1 font-mono text-xl font-bold">{cfg?.entries ?? "—"}</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3">
            <p className="text-xs text-muted-foreground">Deadline (local)</p>
            <p className="mt-1 font-mono text-xs font-semibold">{cfg ? fmt(cfg.deadlineMs) : "—"}</p>
            <p className="text-[10px] text-muted-foreground">tz label: {cfg?.tzLabel || "UTC"}</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3">
            <p className="text-xs text-muted-foreground">Entries closed</p>
            <p className="mt-1 font-mono text-sm font-bold">{cfg?.closed ? "YES" : "no"}</p>
            <Button size="sm" variant="outline" className="mt-1 h-6 rounded-lg px-2 text-[11px]"
              onClick={() => void run("config", { closed: !cfg?.closed })}>
              {cfg?.closed ? "Reopen" : "Close now"}
            </Button>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3">
            <p className="text-xs text-muted-foreground">Draw state</p>
            <p className="mt-1 font-mono text-sm font-bold">{draw?.status || "not drawn"}</p>
            {cfg?.granted && <p className="text-[10px] text-emerald-400">accounts granted</p>}
          </div>
        </div>

        {/* deadline editor */}
        <div className="flex flex-wrap items-end gap-2">
          <div>
            <p className="mb-1 text-xs text-muted-foreground">Cutoff date &amp; time (your local tz)</p>
            <Input type="datetime-local" value={deadline} onChange={(e) => setDeadline(e.target.value)} className="h-9 w-56 rounded-lg" />
          </div>
          <div>
            <p className="mb-1 text-xs text-muted-foreground">Timezone label</p>
            <Input value={tz} onChange={(e) => setTz(e.target.value)} className="h-9 w-36 rounded-lg" placeholder="UTC" />
          </div>
          <Button size="sm" className="h-9 rounded-lg"
            disabled={!deadline || busy === "config"}
            onClick={() => void run("config", { deadlineMs: new Date(deadline).getTime(), tzLabel: tz })}>
            Save deadline
          </Button>
        </div>

        {/* entrants (latest 100) */}
        <div className="rounded-xl border border-white/10">
          <div className="flex items-center justify-between border-b border-white/10 px-3 py-2 text-xs font-semibold text-muted-foreground">
            <span>Entry log (latest {data?.entrants?.length ?? 0})</span>
            <span>{cfg?.entries ?? 0} total</span>
          </div>
          <div className="max-h-36 overflow-y-auto">
            {(data?.entrants || []).map((e) => (
              <div key={e.uid} className="flex items-center justify-between px-3 py-1.5 text-xs">
                <span className="font-mono text-white/80">{e.uid.slice(0, 10)}…{e.username ? ` (${e.username})` : ""}</span>
                <span className="text-muted-foreground">{fmt(e.enteredAt)} {e.emailVerified && <BadgeCheck className="ml-1 inline h-3 w-3 text-emerald-400" />}</span>
              </div>
            ))}
            {!data?.entrants?.length && <p className="px-3 py-3 text-xs text-muted-foreground">No entries yet.</p>}
          </div>
        </div>

        {/* draw workflow */}
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" className="h-9 rounded-lg bg-emerald-500 text-black hover:bg-emerald-400"
            disabled={busy !== null || cfg?.drawn}
            onClick={() => void run("draw")}>
            Run random draw (50 winners)
          </Button>
          <Button size="sm" variant="outline" className="h-9 rounded-lg"
            disabled={busy !== null || !draw || draw.status !== "proposed"}
            onClick={() => void run("approve", draw ? { winners: draw.winners } : undefined)}>
            Approve draw
          </Button>
          <Button size="sm" variant="outline" className="h-9 rounded-lg"
            disabled={busy !== null || !draw || draw.status !== "approved"}
            onClick={() => void run("grant")}>
            Grant accounts
          </Button>
          {note && <span className="text-xs font-semibold text-amber-300">{note}</span>}
        </div>

        {/* proposed winners review */}
        {draw?.winners?.length ? (
          <div className="rounded-xl border border-white/10">
            <div className="flex items-center justify-between border-b border-white/10 px-3 py-2 text-xs font-semibold text-muted-foreground">
              <span>Proposed winners (immutable record)</span>
              <span className="font-mono">seed sha256: {String(draw.seedHash).slice(0, 14)}…</span>
            </div>
            <div className="grid max-h-48 gap-y-1 overflow-y-auto p-3 sm:grid-cols-2">
              {draw.winners.map((w, i) => (
                <div key={w.uid + i} className="flex items-center justify-between rounded-lg bg-white/[0.03] px-2 py-1 text-xs">
                  <span className="font-mono text-white/80">{w.uid.slice(0, 10)}…{w.username ? ` (${w.username})` : ""}</span>
                  <span className="font-semibold text-emerald-300">{w.prizeLabel}</span>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {/* audit history */}
        {draw?.audit?.length ? (
          <div className="rounded-xl border border-white/10 p-3">
            <p className="mb-1 text-xs font-semibold text-muted-foreground">Audit history</p>
            {draw.audit.map((a: any, i: number) => (
              <p key={i} className="font-mono text-[11px] text-white/60">{fmt(a.at)} · {a.op} · by {String(a.by).slice(0, 10)}…{a.eligibleCount != null ? ` · eligible ${a.eligibleCount}` : ""}</p>
            ))}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
