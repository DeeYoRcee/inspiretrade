#!/usr/bin/env python3
"""P89 — frames back inside Titles; catalog trimmed to rookie/contender/apex/vip(+ceo hidden); Pro title at 50; VIP-frame auto-expiry."""
import re

# ---------------------------------------------------------------------------
# A. shared/frames.ts — catalog: rookie/contender/apex + vip + ceo(exclusive)
# ---------------------------------------------------------------------------
F = "shared/frames.ts"
s = open(F, encoding="utf-8").read()

s = s.replace("""  /** exclusive frames cannot be equipped by normal users (server-enforced) */
  exclusive?: boolean;
}""",
"""  /** exclusive frames cannot be equipped by normal users (server-enforced) */
  exclusive?: boolean;
  /** P89 — requires an ACTIVE premium membership (server-enforced via
   *  vipEntitlement); swept automatically when the membership expires */
  vipOnly?: boolean;
}""")

# replace the whole FRAMES_LIST between its start and the closing "];"
start = s.index("const FRAMES_LIST: FrameDef[] = [")
end = s.index("];", start) + 2
new_list = """const FRAMES_LIST: FrameDef[] = [
  // --- P76 level-title progression (Rookie → Contender → Apex) ---
  {
    id: "rookie",
    name: "Rookie",
    desc: "Level 10 title frame — a soft, friendly slate-blue ring for new traders.",
    ring: "linear-gradient(135deg, #93c5fd 0%, #64748b 55%, #cbd5e1 100%)",
    edge: "#1e293b",
    glow: "",
  },
  {
    id: "contender",
    name: "Contender",
    desc: "Level 20 title frame — warm bronze-and-amber metalwork, clearly a step up.",
    ring: "conic-gradient(from 30deg, #fbbf24 0%, #92400e 25%, #fcd34d 50%, #92400e 75%, #fbbf24 100%)",
    edge: "#2b1a05",
    glow: "rgba(251, 191, 36, 0.22)",
  },
  {
    id: "apex",
    name: "Apex",
    desc: "Level 30 title frame — violet plasma sweep over deep indigo, the top of the family.",
    ring: "conic-gradient(from 200deg, #c084fc 0%, #4c1d95 22%, #f0abfc 46%, #4c1d95 70%, #c084fc 100%)",
    edge: "#1e1035",
    glow: "rgba(192, 132, 252, 0.28)",
  },
  // --- P89 — membership frame: lives only while Premium is active ---
  {
    id: "vip",
    name: "VIP",
    desc: "Premium membership frame — stays on the profile while Premium is active and is removed automatically when it ends.",
    ring: "linear-gradient(135deg, #a78bfa 0%, #7c3aed 45%, #e879f9 100%)",
    edge: "#2a1e4a",
    glow: "rgba(167, 139, 250, 0.30)",
    vipOnly: true,
  },
  // --- CEO bezel: exclusive, server-gated, NOT shown in the general gallery ---
  {
    id: "ceo",
    name: "CEO",
    desc: "Official InspireTrade CEO frame — black and gold metallic bezel. Exclusive to the platform's CEO account.",
    ring: "conic-gradient(from 90deg, #facc15 0%, #111114 18%, #fde68a 38%, #111114 58%, #facc15 78%, #111114 100%)",
    edge: "#0a0a0c",
    glow: "rgba(250, 204, 21, 0.30)",
    exclusive: true,
  },
];"""
s = s[:start] + new_list + s[end:]
open(F, "w", encoding="utf-8").write(s)
print("frames.ts catalog trimmed (4 + ceo)")

# ---------------------------------------------------------------------------
# B. shared/xp.ts — Pro title at level 50 (no frame), frame optional
# ---------------------------------------------------------------------------
X = "shared/xp.ts"
x = open(X, encoding="utf-8").read()
x = x.replace("""  /** frame id equipped together with the title (ProfileFrame variant) */
  frame: string;
}""",
"""  /** frame id equipped together with the title (ProfileFrame variant);
   *  P89 — optional: a title may exist without a frame (Pro at level 50) */
  frame?: string;
}""")
x = x.replace("""/** The three initial title milestones — one progression family. */
export const LEVEL_TITLES: LevelTitleDef[] = [
  { id: "rookie", level: 10, name: "Rookie", frame: "rookie" },
  { id: "contender", level: 20, name: "Contender", frame: "contender" },
  { id: "apex", level: 30, name: "Apex", frame: "apex" },
];""",
"""/** Title milestones — one progression family, capped by the Pro title (P89). */
export const LEVEL_TITLES: LevelTitleDef[] = [
  { id: "rookie", level: 10, name: "Rookie", frame: "rookie" },
  { id: "contender", level: 20, name: "Contender", frame: "contender" },
  { id: "apex", level: 30, name: "Apex", frame: "apex" },
  { id: "pro", level: 50, name: "Pro" },
];""")
open(X, "w", encoding="utf-8").write(x)
print("xp.ts Pro title added")

# ---------------------------------------------------------------------------
# C. claim.ts — title-equip writes a frame ONLY when the title has one
# ---------------------------------------------------------------------------
C = "api/_src/rewards/claim.ts"
c = open(C, encoding="utf-8").read()
old = """    await rtdb().ref(`economy/${user.uid}/equippedTitle`).set(titleId);
    await rtdb().ref(`frames/${user.uid}`).set({ frame: title.frame, at: Date.now() });
    await logLedger({ type: "title_equip", uid: user.uid, titleId, frame: title.frame, level });
    return res.status(200).json({ ok: true, titleId, frame: title.frame, level });"""
new = """    await rtdb().ref(`economy/${user.uid}/equippedTitle`).set(titleId);
    // P89 — only titles WITH a frame touch frames/{uid} (Pro has none: the
    // currently equipped frame must survive equipping Pro)
    if (title.frame) {
      await rtdb().ref(`frames/${user.uid}`).set({ frame: title.frame, at: Date.now() });
    }
    await logLedger({ type: "title_equip", uid: user.uid, titleId, frame: title.frame ?? null, level });
    return res.status(200).json({ ok: true, titleId, frame: title.frame ?? null, level });"""
assert c.count(old) == 1
c = c.replace(old, new)
open(C, "w", encoding="utf-8").write(c)
print("claim.ts conditional frame write")

# ---------------------------------------------------------------------------
# D. admin/frame.ts — VIP frame gate (server-enforced premium)
# ---------------------------------------------------------------------------
D = "api/_src/admin/frame.ts"
d = open(D, encoding="utf-8").read()
old_imp = 'import { getAdminRole, writeAdminAlert } from "../lib/platform";'
assert d.count(old_imp) == 1
d = d.replace(old_imp, old_imp + "\nimport { vipEntitlement } from \"../lib/vip\";")
old_gate = """    if (def.exclusive) {"""
new_gate = """    // P89 — the VIP frame requires an ACTIVE premium membership (server
    // truth via the same entitlement every VIP gate uses); the membership
    // expiry sweeps remove it automatically, this gate closes the loop
    if (def.vipOnly && !(await vipEntitlement(user.uid))) {
      await writeAdminAlert(
        {
          type: "suspicious_activity",
          severity: "warning",
          uid: user.uid,
          text: `Non-VIP attempted to equip the membership-only "${def.id}" frame`,
        },
        `frame-${def.id}-${user.uid}`,
      );
      throw new HttpError(403, "FRAME_FORBIDDEN", "This frame requires an active Premium membership");
    }
    if (def.exclusive) {"""
assert d.count(old_gate) == 1
d = d.replace(old_gate, new_gate)
open(D, "w", encoding="utf-8").write(d)
print("frame.ts VIP gate")

# ---------------------------------------------------------------------------
# E. whop/verify.ts — premium expiry sweeps the VIP frame off the profile
# ---------------------------------------------------------------------------
V = "api/_src/whop/verify.ts"
v = open(V, encoding="utf-8").read()
old_exp = """    if (!whopOwned && profile.isPremium === true && ownerUntil > 0 && Date.now() > ownerUntil) {
      await db.ref(`users/${uid}/profile`).update({ isPremium: false, vip: false });
      await logLedger({ type: "owner_grant_expired", uid, at: Date.now() });
    }"""
new_exp = """    if (!whopOwned && profile.isPremium === true && ownerUntil > 0 && Date.now() > ownerUntil) {
      await db.ref(`users/${uid}/profile`).update({ isPremium: false, vip: false });
      // P89 — the membership frame cannot outlive the membership: sweep it
      // the moment the grant expires (read-own RTDB listener updates the
      // client instantly; the publish path picks it up on the next save)
      try {
        const frSnap = await db.ref(`frames/${uid}`).get();
        if (frSnap.val()?.frame === "vip") await db.ref(`frames/${uid}`).remove();
      } catch { /* frame sweep is best-effort */ }
      await logLedger({ type: "owner_grant_expired", uid, at: Date.now() });
    }"""
assert v.count(old_exp) == 1
v = v.replace(old_exp, new_exp)
open(V, "w", encoding="utf-8").write(v)
print("verify.ts expiry sweep")

# ---------------------------------------------------------------------------
# F. grant-vip.ts — owner REVOKE removes the VIP frame immediately
# ---------------------------------------------------------------------------
G = "api/_src/admin/grant-vip.ts"
g = open(G, encoding="utf-8").read()
old_upd = """  await rtdb().ref(`users/${targetUid}/profile`).update({
    isPremium: vip,
    premiumPlan: vip ? plan : null,
    vip,
    premiumSince: vip ? Date.now() : null,"""
new_upd = """  // P89 — revoking VIP takes the membership frame with it, immediately
  if (!vip) {
    try {
      const frSnap = await rtdb().ref(`frames/${targetUid}`).get();
      if (frSnap.val()?.frame === "vip") await rtdb().ref(`frames/${targetUid}`).remove();
    } catch { /* frame sweep is best-effort */ }
  }
  await rtdb().ref(`users/${targetUid}/profile`).update({
    isPremium: vip,
    premiumPlan: vip ? plan : null,
    vip,
    premiumSince: vip ? Date.now() : null,"""
assert g.count(old_upd) == 1
g = g.replace(old_upd, new_upd)
open(G, "w", encoding="utf-8").write(g)
print("grant-vip.ts revoke sweep")

# ---------------------------------------------------------------------------
# K. Navbar — remove the Frames dropdown item (frames live inside Titles)
# ---------------------------------------------------------------------------
N = "client/src/components/layout/Navbar.tsx"
n = open(N, encoding="utf-8").read()
old_nav = '<DropdownMenuItem onSelect={() => navigate("/frames")} className="cursor-pointer gap-2"><Frame className="h-4 w-4" />{t("framesNav")}</DropdownMenuItem>'
assert n.count(old_nav) == 1
n = n.replace(old_nav, "")
n = n.replace("Users, Zap, Frame }", "Users, Zap }")
open(N, "w", encoding="utf-8").write(n)
print("Navbar Frames item removed")

# ---------------------------------------------------------------------------
# J. App.tsx — remove the /frames route entirely
# ---------------------------------------------------------------------------
A = "client/src/App.tsx"
a = open(A, encoding="utf-8").read()
a = a.replace('\nimport FramesPage from "@/pages/FramesPage";', "")
a = a.replace('\n        <Route path="/frames"><FramesRoute /></Route>', "")
old_fr = """
function FramesRoute() {
  const { user, loading } = useAuth();
  if (loading) return <LoadingScreen />;
  if (!user) return <AuthPage />;
  return <AppLayout><FramesPage /></AppLayout>;
}"""
assert a.count(old_fr) == 1
a = a.replace(old_fr, "")
open(A, "w", encoding="utf-8").write(a)
print("App.tsx /frames route removed")

# ---------------------------------------------------------------------------
# L. i18n — drop nav keys, VIP-note rewording (4 locales)
# ---------------------------------------------------------------------------
LC = "client/src/lib/language-context.tsx"
l = open(LC, encoding="utf-8").read()
l = re.sub(r'^\s*framesNav: "[^"]*",\n', "", l, flags=re.M)
l = re.sub(r'^\s*framesNavHint: "[^"]*",\n', "", l, flags=re.M)
notes = {
    'frameExclusiveNote: "The CEO frame is exclusive to the official InspireTrade CEO account and cannot be purchased or unlocked.",':
        'frameExclusiveNote: "The VIP frame stays on your profile while your Premium is active — it is removed automatically when Premium ends.",',
    'frameExclusiveNote: "Рамка CEO — эксклюзив официального CEO-аккаунта InspireTrade, её нельзя купить или получить.",':
        'frameExclusiveNote: "VIP-рамка остаётся на профиле, пока активен Premium, и снимается автоматически после его окончания.",',
    '''frameExclusiveNote: "CEO ramkasi rasmiy InspireTrade CEO hisobiga xos — uni sotib olib yoki ochib bo'lmaydi.",''':
        "frameExclusiveNote: \"VIP ramka Premium faol bo'lganda profilingizda qoladi — Premium tugagach avtomatik olinadi.\",",
    'frameExclusiveNote: "إطار CEO حصري لحساب الرئيس الرسمي في InspireTrade ولا يمكن شراؤه أو فتحه.",':
        'frameExclusiveNote: "يبقى إطار VIP على ملفك الشخصي طوال فترة Premium ويُزال تلقائيًا عند انتهائه.",',
}
for old_n, new_n in notes.items():
    assert l.count(old_n) == 1, old_n[:60]
    l = l.replace(old_n, new_n)
open(LC, "w", encoding="utf-8").write(l)
print("i18n keys cleaned")

# ---------------------------------------------------------------------------
# I. ProfilePage — remove the frames gallery section (stays on Titles);
#    the HERO card keeps rendering the equipped frame
# ---------------------------------------------------------------------------
P = "client/src/pages/ProfilePage.tsx"
p = open(P, encoding="utf-8").read()
sec_start = p.index("      {/* P75 — profile frames: gallery + preview + equip/remove.")
sec_end = p.index("</section>", sec_start) + len("</section>\n")
p = p[:sec_start] + p[sec_end:]
# strip the blank line pair left behind
p = p.replace("\n\n\n      {/* Actions */}", "\n\n      {/* Actions */}")
# unused hooks/imports after the removal (hero card still uses equippedFrame)
p = p.replace('import { FRAMES, getFrame } from "@shared/frames";\n', "")
p = p.replace('import { useEquippedFrame, useFrameRole } from "@/hooks/use-frame";',
              'import { useEquippedFrame } from "@/hooks/use-frame";')
p = p.replace("  const isSuperAdmin = useFrameRole();\n", "")
open(P, "w", encoding="utf-8").write(p)
print("ProfilePage frames section removed")

# ---------------------------------------------------------------------------
# M. PUBG wording cleanup (comments only — the visible hint key is gone)
# ---------------------------------------------------------------------------
PF = "client/src/components/profile/ProfileFrame.tsx"
pf = open(PF, encoding="utf-8").read()
pf = pf.replace("PUBG-Mobile-style frame", "frame band").replace("like PUBG Mobile profile frames", "like a nameplate")
open(PF, "w", encoding="utf-8").write(pf)
print("comment wording cleaned")
