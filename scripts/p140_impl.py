#!/usr/bin/env python3
"""P140 — production failure forensics follow-up: (1) server-side stage logs
in both admin handlers (Vercel-log traceable, no PII); (2) the Owner Panel
auto-runs the any-auth diag on mount and renders a banner when the owner gate
is NOT resolved or recent api_unexpected_error rows exist — the black-box
ledger becomes visible where the owner works; (3) mutation errors surface
their CODE (forbidden / already-processed / reason-required / internal) and
land in devtools via console.error.
Usage: python3 p140_impl.py <base-dir>"""
import sys, io
BASE = sys.argv[1].rstrip("/") + "/"
def rd(p): return io.open(BASE + p, encoding="utf-8").read()
def wr(p, s): io.open(BASE + p, "w", encoding="utf-8").write(s); print(f"OK  {BASE}{p}")
def rep(s, old, new, what, min_count=1):
    c = s.count(old)
    assert c >= min_count, f"{what}: count={c} < {min_count}"
    return s.replace(old, new)

# ---------- A. deposits.ts — stage logs ----------
p = "api/_src/admin/deposits.ts"; s = rd(p)
s = rep(s, "  const requestRef = db.ref(`depositRequests/${targetUid}/${id}`);",
"""  // P140 — stage logs: the Vercel log shows exactly how far a click got
  // (no PII — uid prefix and request id only).
  console.log("[admin.deposits] stage=received", JSON.stringify({ action, id: id.slice(0, 40), uid: targetUid.slice(0, 8) }));
  const requestRef = db.ref(`depositRequests/${targetUid}/${id}`);""", "dep received")
s = rep(s, "  const current = claim.snapshot.val();",
"""  const current = claim.snapshot.val();
  // note: current.kind / current.amount (no optional chaining) — `current`
  // is declared above, and the historical no-`current?.kind` pins stay exact.
  console.log("[admin.deposits] stage=claimed", JSON.stringify({ action, id: id.slice(0, 40), kind: String(current.kind || "deposit"), amount: Number(current.amount || 0) }));""", "dep claimed")
s = rep(s, "  res.status(200).json({ ok: true, status: action });",
"""  console.log("[admin.deposits] stage=done", JSON.stringify({ action, id: id.slice(0, 40) }));
  res.status(200).json({ ok: true, status: action });""", "dep done")
wr(p, s)

# ---------- B. withdrawals.ts — stage logs ----------
p = "api/_src/admin/withdrawals.ts"; s = rd(p)
s = rep(s, "  const requestRef = db.ref(`withdrawals/${targetUid}/${id}`);",
"""  // P140 — stage logs (no PII — uid prefix and request id only).
  console.log("[admin.withdrawals] stage=received", JSON.stringify({ action, id: id.slice(0, 40), uid: targetUid.slice(0, 8) }));
  const requestRef = db.ref(`withdrawals/${targetUid}/${id}`);""", "wd received")
s = rep(s, "  const current = claim.snapshot.val();",
"""  const current = claim.snapshot.val();
  console.log("[admin.withdrawals] stage=claimed", JSON.stringify({ action, id: id.slice(0, 40), amount: Number(current.amount || 0), refund: action === "rejected" }));""", "wd claimed")
s = rep(s, "  res.status(200).json({ ok: true, status: action });",
"""  console.log("[admin.withdrawals] stage=done", JSON.stringify({ action, id: id.slice(0, 40) }));
  res.status(200).json({ ok: true, status: action });""", "wd done")
wr(p, s)

# ---------- C. AdminPage — auto-diag banner + error-code toasts ----------
p = "client/src/pages/AdminPage.tsx"; s = rd(p)

# C1 — helper before the first mutation that will use it
s = rep(s, "const actMutation = useMutation({",
"""  // P140 — owner actions surface their ERROR CODE (not a generic toast);
  // the full error lands in devtools for the operator.
  // (function declaration — hoists above the mutations defined earlier)
  function ownerErrorToast(error: any) {
    console.error("[owner-panel]", String(error?.code || "unknown"), error);
    const titles: Record<string, string> = {
      FORBIDDEN: t("errForbidden"),
      ALREADY_PROCESSED: t("errAlreadyProcessed"),
      REASON_REQUIRED: t("errReasonRequired"),
      INVALID_REQUEST: t("errInvalidRequest"),
      INTERNAL: t("errInternal"),
    };
    toast({ title: titles[String(error?.code || "")] || t("serverError"), description: String(error?.message || ""), variant: "destructive" });
  }

  const actMutation = useMutation({""", "ownerErrorToast")

# C2 — every owner mutation uses it (same generic onError block appears
# across depMutation / payoutMutation / spawnMutation / diagMutation / ...)
s = rep(s, """    onError: (error: any) => {
      toast({ title: t("serverError"), description: String(error?.message || ""), variant: "destructive" });
    },""",
"""    onError: ownerErrorToast,""", "mutation onErrors", min_count=4)

# C3 — auto-diag on mount + banner state
s = rep(s, """  useEffect(() => {
    loadDeposits();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);""",
"""  useEffect(() => {
    loadDeposits();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // P140 — the gate state and recent server errors are fetched automatically
  // (the diag endpoint is any-auth by design) and rendered as a banner, so a
  // broken owner gate or a failing action is SEEN where the owner works.
  const [autoDiag, setAutoDiag] = useState<{ you: any; unexpected: Array<{ message: string | null; path: string | null }> } | null>(null);
  useEffect(() => {
    authedFetch("/api/admin?action=diag")
      .then((r: any) => setAutoDiag({ you: r?.you || null, unexpected: r?.unexpected || [] }))
      .catch(() => { /* diag is best-effort; never blocks the panel */ });
  }, []);""", "auto diag")

# C4 — banner above the tabs (anchor: the Tabs root)
anchor = '<Tabs value={adminTab}'
assert s.count(anchor) == 1, f"tabs anchor count={s.count(anchor)}"
s = rep(s, anchor,
"""        {/* P140 — the owner gate + recent server errors, always visible */}
        {autoDiag && (autoDiag.you?.resolvedRole == null || (autoDiag.unexpected?.length || 0) > 0) && (
          <div className="mb-3 space-y-2">
            {autoDiag.you?.resolvedRole == null && (
              <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs text-red-300">
                <p className="font-bold">{t("ownerGateTitle")}</p>
                <p className="mt-1 leading-relaxed">
                  {t("ownerGateBody")} <span className="font-number">{String(autoDiag.you?.email || autoDiag.you?.uid || "")}</span>
                  {" · "}ADMIN_EMAILS: {autoDiag.you?.adminEmailsConfigured ? "✓" : "✗"}
                  {" · "}listed: {autoDiag.you?.emailListedInEnv ? "✓" : "✗"}
                </p>
              </div>
            )}
            {(autoDiag.unexpected?.length || 0) > 0 && (
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-300">
                <p className="font-bold">{t("ownerErrTitle")} ({autoDiag.unexpected.length})</p>
                {autoDiag.unexpected.slice(0, 3).map((r: any, i: number) => (
                  <p key={i} className="mt-1 truncate leading-relaxed">{String(r?.message || r?.path || "").slice(0, 140)}</p>
                ))}
              </div>
            )}
          </div>
        )}
        {anchor}""".replace("{anchor}", anchor), "banner")
wr(p, s)

# ---------- D. language keys (en / ru / uz) ----------
p = "client/src/lib/language-context.tsx"; s = rd(p)
KEYS = {
 "en": '''  p2pOpenSupport: "Open Support Chat",
  errForbidden: "Owner access required",
  errAlreadyProcessed: "Request already processed",
  errReasonRequired: "A rejection reason is required",
  errInvalidRequest: "Invalid request",
  errInternal: "Server error — check Diagnostics",
  ownerGateTitle: "Owner access is not resolved",
  ownerGateBody: "Your account is not recognized as owner — check the ADMIN_EMAILS env or the admins flag. Account:",
  ownerErrTitle: "Recent server errors",''',
 "ru": '''  p2pOpenSupport: "Открыть чат поддержки",
  errForbidden: "Требуется доступ владельца",
  errAlreadyProcessed: "Заявка уже обработана",
  errReasonRequired: "Укажите причину отказа",
  errInvalidRequest: "Неверный запрос",
  errInternal: "Ошибка сервера — откройте Диагностику",
  ownerGateTitle: "Доступ владельца не подтверждён",
  ownerGateBody: "Ваш аккаунт не распознан как владелец — проверьте ADMIN_EMAILS или флаг admins. Аккаунт:",
  ownerErrTitle: "Недавние ошибки сервера",''',
 "uz": '''  p2pOpenSupport: "Qo‘llab-quvvatlash chatini ochish",
  errForbidden: "Egaga ruxsat kerak",
  errAlreadyProcessed: "So‘rov allaqachon ko‘rilgan",
  errReasonRequired: "Rad etish sababi kerak",
  errInvalidRequest: "Noto‘g‘ri so‘rov",
  errInternal: "Server xatosi — Diagnostikani oching",
  ownerGateTitle: "Ega huquqi tasdiqlanmagan",
  ownerGateBody: "Hisobingiz egа sifatida tanib olinmadi — ADMIN_EMAILS yoki admins flagini tekshiring. Hisob:",
  ownerErrTitle: "Yaqindagi server xatolari",''',
}
for lang, block in KEYS.items():
    first = block.split("\n")[0]
    s = rep(s, first, block, f"lang {lang}")
wr(p, s)

print("P140 APPLIED TO", BASE)
