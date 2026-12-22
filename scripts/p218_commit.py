#!/usr/bin/env python3
"""P218/P219 turn — single atomic commit + push of the disk reality.

Same plumbing as p217_commit.py (filesystem walk, one commit on origin/main;
the unpushed junk auto-commit eae14ed is intentionally orphaned).
Commit message:
  P218: RTDB privilege escalation fix + P219 prop profit XP notification
"""
import subprocess, os, sys, tempfile

REPO = "/home/z/my-project"
os.chdir(REPO)
SKIP_DIRS = {".git", "node_modules", "dist", "upload", "download", "skills",
             ".p168keep", ".vercel", ".cache", "InspireTrade", ".next"}

def sh(args, env=None, check=True):
    r = subprocess.run(args, capture_output=True, text=True,
                       env={**os.environ, **(env or {})})
    if check and r.returncode != 0:
        print("CMD FAIL:", " ".join(args)[:200], "\n", (r.stderr or r.stdout)[-500:])
        sys.exit(1)
    return r

BASE = sh(["git", "rev-parse", "origin/main"]).stdout.strip()
print("BASE(origin/main):", BASE[:14])

env = {"GIT_INDEX_FILE": tempfile.mktemp()}
sh(["git", "read-tree", BASE], env)
ls = sh(["git", "ls-tree", BASE, "InspireTrade"]).stdout.strip()
if ls:
    parts = ls.split()
    sh(["git", "update-index", "--add", "--cacheinfo",
        f"{parts[0]},{parts[2]},InspireTrade"], env)

count = 0
for root, dirs, files in os.walk(REPO):
    dirs[:] = [d for d in dirs if d not in SKIP_DIRS]
    for fn in files:
        p = os.path.relpath(os.path.join(root, fn), REPO)
        if p.endswith((".log", ".DS_Store", ".tmp")) or p.startswith("--"):
            continue
        if sh(["git", "check-ignore", "-q", p], check=False).returncode == 0:
            continue
        b = sh(["git", "hash-object", "-w", "--", p]).stdout.strip()
        sh(["git", "update-index", "--add", "--cacheinfo", f"100644,{b},{p}"], env)
        count += 1
print("staged files:", count)

# deterministic deletions (the sandbox disk can transiently re-sync): the four
# stale car wallpapers MUST be absent from the tree regardless of disk flicker
for gone in ["client/public/backgrounds/bmw.jpg", "client/public/backgrounds/lamborghini.jpg",
             "client/public/backgrounds/mercedes.jpg", "client/public/backgrounds/porsche.jpg"]:
    sh(["git", "update-index", "--force-remove", gone], env)

tree = sh(["git", "write-tree"], env).stdout.strip()
n = len(sh(["git", "ls-tree", "-r", tree, "--name-only"]).stdout.splitlines())
print("tree files:", n)
for must in ["database.rules.json",
             "api/_src/lib/xp-server.ts",
             "client/src/components/level/ProfitXpToast.tsx",
             "tests/p218-rules-security.test.ts",
             "tests/p219-profit-xp-notification.test.ts",
             "scripts/p218_emulator_test.mjs"]:
    assert sh(["git", "cat-file", "-e", f"{tree}:{must}"], check=False).returncode == 0, f"missing {must}"
for gone in ["client/public/backgrounds/bmw.jpg", "client/public/backgrounds/lamborghini.jpg",
             "client/public/backgrounds/mercedes.jpg", "client/public/backgrounds/porsche.jpg"]:
    assert sh(["git", "cat-file", "-e", f"{tree}:{gone}"], check=False).returncode != 0, f"should be deleted: {gone}"

commit = sh(["git", "commit-tree", tree, "-p", BASE,
    "-m", "P218: RTDB privilege escalation fix + P219 prop profit XP notification",
    "-m",
    "P218 root cause: users/$uid carried a blanket .write ($uid === auth.uid) "
    "while the P214 fix only added .validate on ceo/vip/premiumUntil/"
    "usernameCap/premiumInterval — and RTDB .validate is skipped on DELETE, so "
    "a client could delete those fields (or the whole profile/user subtree), "
    "and a parent-level .write cannot be revoked by child rules. Fix: the "
    "blanket grant is replaced by a conditional write requiring all five "
    "fields to be UNCHANGED between data and newData (blocks create, update "
    "AND delete, plus whole-profile/tree deletes that would touch them). Every "
    "audited client write keeps working (profile save, titleHidden, "
    "claimUsername root multi-path update, prefs, chartSettings, "
    "instrumentSettings, watchlists, terminalSettings, journalSync); Admin SDK "
    "grants are unaffected (the SDK bypasses rules). Verified with REAL "
    "Firebase RTDB emulator rule evaluation (scripts/p218_emulator_test.mjs, "
    "pinned firebase-tools@13.29.1 because the latest CLI needs Java 25): "
    "21/21 PASS — update/create/delete blocked for all five fields, cross-user "
    "blocked, whole-tree delete blocked, all legit writes green, admin grant "
    "green and the afterwards client flip denied with vip still true. "
    "Structural tests: p218-rules-security (4 PASS). DEPLOY NOT RUN FROM THE "
    "SANDBOX: no Firebase credentials (CLI: 'Failed to authenticate, have you "
    "run firebase login?'); the owner must run: firebase deploy --only "
    "database --project inspiretradez-7f020. "
    "P219: the prop trading profit XP (1 XP per $1 realized CHALLENGE profit, "
    "P183) is awarded post-commit through the central idempotent grantXpOnce "
    "engine but had NO notification. grantXpOnce now writes the 'XP earned' "
    "site notification for source trade_profit too — inside the granted "
    "branch only, carrying the ACTUAL credited amount (VIP boost included), "
    "id notifications/{uid}/xp_trade_profit_trade:{tradeId} so one grant = "
    "one notification and simultaneous awards land as separate ids. The XP "
    "formulas, eligibility, dedupe markers, the level-up/daily/vip_first/"
    "weekly notifications and the trading settlement are untouched. Client: "
    "ProfitXpToast — gold Level-Up-style toast (existing framer-motion, "
    "reduced-motion safe, top-right desktop / top-center mobile), exactly-once "
    "via the server-side xpToastSeenAt marker, riding the notification-center "
    "queue; offline traders get it on the next login. Tests: "
    "p219-profit-xp-notification (6 PASS) + full bundle 80 PASS, 0 FAIL. "
    "Stale unreferenced car wallpapers (bmw/lamborghini/mercedes/porsche.jpg) "
    "deleted per the owner's reward-removal request (the P118 §2c regression "
    "is green again)."
    ]).stdout.strip()
sh(["git", "update-ref", "refs/heads/main", commit])
print("commit:", commit[:14])

pr = subprocess.run(["git", "push", "origin", "main", "--atomic"],
                    capture_output=True, text=True)
out = (pr.stdout or pr.stderr).strip()
print("push rc:", pr.returncode, "|", out.splitlines()[-1] if out else "")
sys.exit(0 if pr.returncode == 0 else 2)
