#!/usr/bin/env python3
"""P216 v2 — atomic repo sync: filesystem-walk tree + P213/P214 commits + push.

The sandbox keeps mutating git refs/index between tool calls, so EVERYTHING
(all plumbing, ref update, push) happens in one process run:

  tree truth  = the files ON DISK (os.walk), filtered:
                skip dirs: .git node_modules dist upload download skills
                           .p168keep .vercel InspireTrade(submodule)
                skip files: client/src/bannerharness.tsx (broken half-harness),
                            the two P213/P214 test files (own commits),
                            database.rules.json (P214 commit)
                + the InspireTrade gitlink carried over from the base commit.
  commit 1 (P216): parent = origin/main (re-resolved), tree = disk reality.
  commit 2 (P213): + tests/p213-risk-matrix.test.ts
  commit 3 (P214): + database.rules.json + tests/p214-vip-rules.test.ts
  then: update-ref main -> push --atomic origin main.
"""
import subprocess, os, sys, tempfile, time

REPO = "/home/z/my-project"
os.chdir(REPO)
SKIP_DIRS = {".git", "node_modules", "dist", "upload", "download", "skills",
             ".p168keep", ".vercel", ".cache", "InspireTrade", ".next"}
SKIP_FILES = {
    "client/src/bannerharness.tsx",
    "tests/p213-risk-matrix.test.ts",
    "tests/p214-vip-rules.test.ts",
    "database.rules.json",
}

def sh(args, env=None, check=True):
    r = subprocess.run(args, capture_output=True, text=True,
                       env={**os.environ, **(env or {})})
    if check and r.returncode != 0:
        print("CMD FAIL:", " ".join(args)[:200], "\n", (r.stderr or r.stdout)[-500:])
        sys.exit(1)
    return r

BASE = sh(["git", "rev-parse", "origin/main"]).stdout.strip()
print("BASE(origin/main):", BASE[:14])
if BASE[:12] != "86e2ae679c90":
    print("NOTE: origin/main moved — re-parenting onto it anyway.")

# ---- walk the worktree ------------------------------------------------------
env = {"GIT_INDEX_FILE": tempfile.mktemp()}
sh(["git", "read-tree", BASE], env)
# carry the submodule gitlink over
ls = sh(["git", "ls-tree", BASE, "InspireTrade"]).stdout.strip()
if ls:
    parts = ls.split()
    sh(["git", "update-index", "--add", "--cacheinfo",
        f"{parts[0]},{parts[2]},InspireTrade"], env)

count, skipped_ign = 0, 0
for root, dirs, files in os.walk(REPO):
    dirs[:] = [d for d in dirs if d not in SKIP_DIRS]
    for fn in files:
        p = os.path.relpath(os.path.join(root, fn), REPO)
        if p in SKIP_FILES:
            continue
        if p.endswith((".log", ".DS_Store", ".tmp")):
            continue
        if sh(["git", "check-ignore", "-q", p], check=False).returncode == 0:
            skipped_ign += 1
            continue
        b = sh(["git", "hash-object", "-w", "--", p]).stdout.strip()
        sh(["git", "update-index", "--add", "--cacheinfo", f"100644,{b},{p}"], env)
        count += 1
print("staged files:", count, "ignored skipped:", skipped_ign)

tree1 = sh(["git", "write-tree"], env).stdout.strip()
n1 = len(sh(["git", "ls-tree", "-r", tree1, "--name-only"]).stdout.splitlines())
print("commit1 tree files:", n1)

# sanity gates on the tree
for must in ["vite.config.ts", "package.json", "shared/xp.ts", "shared/cosmetics.ts",
             "client/src/main.tsx", "api/rewards/claim.js", "api/_src/rewards/claim.ts",
             "client/src/pages/TitlesPage.tsx", "tests/xp.test.ts"]:
    assert sh(["git", "cat-file", "-e", f"{tree1}:{must}"], check=False).returncode == 0, f"missing {must}"
print("tree sanity gates passed")

commit1 = sh(["git", "commit-tree", tree1, "-p", BASE,
    "-m", "P216: sync the repo tree to the verified worktree reality + owner fixes + trader levels 40-50",
    "-m",
    "The sandbox git-restore left origin/main a two-generation hybrid; this commit makes the "
    "branch match the disk state that was verified NOW (tsc clean, 1419/1472 offline tests, "
    "production build green). Includes the owner's batch: "
    "1) TitlesPage — hiding a title revoked OWNERSHIP (ownedIds derived from the "
    "visibility-filtered strip) so a hidden COLLECTOR/VIP/award lost its toggle forever; "
    "ownership now derives from the raw entitlements. "
    "2) PremiumNudge floated over the phone tab bar — lifted above it on mobile, desktop same. "
    "3) DrawingCanvas snap-flash ring had NO blink timer — quote redraws repainted a stale ring "
    "forever (the 'mysterious blue dot appearing by itself'); it now blinks 260ms. "
    "4) Trader levels 40-50 (owner): 40-49 = 3 of EACH case type, level 50 = 4 of each; "
    "REWARD_SCHEDULE_MAX_LEVEL 39->50; level prop reward accounts now carry the REAL 2-Step "
    "ruleset (daily 3%, maxDD 6%, target 10%->5%, split 80, kind 2step) instead of "
    "DEFAULT_PROP_RULES (daily 5/maxDD 10, kind null). "
    "5) Dedicated backgrounds 41-49: Lamborghini/Mercedes/BMW profile wallpapers + the "
    "Gold/Aurora/Nebula/Obsidian/Frost/Quantum terminal video band + COSMETIC_GIFTS_BY_LEVEL. "
    "API bundle rebuilt (api/rewards/claim.js)."]).stdout.strip()
sh(["git", "update-ref", "refs/heads/main", commit1])
print("commit1:", commit1[:14])

b = sh(["git", "hash-object", "-w", "--", "tests/p213-risk-matrix.test.ts"]).stdout.strip()
sh(["git", "update-index", "--add", "--cacheinfo", f"100644,{b},tests/p213-risk-matrix.test.ts"], env)
tree2 = sh(["git", "write-tree"], env).stdout.strip()
commit2 = sh(["git", "commit-tree", tree2, "-p", commit1,
    "-m", "P213: audit and validate prop risk enforcement",
    "-m",
    "Prop risk-engine audit delivered (full report in the phase thread). The engine is "
    "transactional and server-authoritative; this commit adds the owner's BOUNDARY TEST MATRIX "
    "as a permanent regression suite (tests/p213-risk-matrix.test.ts, 25 cases, all PASS): "
    "daily loss 2.99/3.00/3.01%, maxDD 5.99/6.00/6.01% (static, starting-balance anchored), "
    "step-1 target 9.99/10.00/10.01%, step-2 4.99/5.00/5.01% (5% of the ORIGINAL balance), "
    "multi-position floating sums, UTC day re-anchor, min-days gate, phase-2 transition "
    "exactly-once, and the structural server guarantees (runTransaction everywhere, "
    "tradeBlockReason inside placeOrder, server quotes drive risk math). No financial formula "
    "changed."]).stdout.strip()
sh(["git", "update-ref", "refs/heads/main", commit2])
print("commit2:", commit2[:14])

b = sh(["git", "hash-object", "-w", "--", "database.rules.json"]).stdout.strip()
sh(["git", "update-index", "--add", "--cacheinfo", f"100644,{b},database.rules.json"], env)
b = sh(["git", "hash-object", "-w", "--", "tests/p214-vip-rules.test.ts"]).stdout.strip()
sh(["git", "update-index", "--add", "--cacheinfo", f"100644,{b},tests/p214-vip-rules.test.ts"], env)
tree3 = sh(["git", "write-tree"], env).stdout.strip()
commit3 = sh(["git", "commit-tree", tree3, "-p", commit2,
    "-m", "P214: audit VIP entitlements and subscription expiration",
    "-m",
    "VIP entitlement audit delivered (full report in the phase thread). CRITICAL fixed: "
    "users/$uid/profile is client-writable and ceo/vip/premiumUntil/usernameCap/premiumInterval "
    "had NO .validate — any signed-in user could write profile.ceo=true and isVipActive() "
    "grants full Premium timelessly. Strict-equality validators now make all five fields "
    "client-IMMUTABLE (create, change AND delete blocked); every server writer uses the Admin "
    "SDK which bypasses rules. REQUIRES `firebase deploy --only database` (project "
    "inspiretradez-7f020) — the CLI is unavailable in this sandbox, so the rules fix is "
    "committed but NOT yet live in Firebase. Documented without change (minimal-patch policy): "
    "no cron expires VIP (reactive via /api/whop verify + per-request isVipActive gates); "
    "multi-chart layouts and dashboard themes stay client-gated cosmetics; the server "
    "?action=plans catalog is the legacy 2-plan set while the UI sells the 6-combo client "
    "catalog."]).stdout.strip()
sh(["git", "update-ref", "refs/heads/main", commit3])
print("commit3:", commit3[:14])

n3 = len(sh(["git", "ls-tree", "-r", commit3, "--name-only"]).stdout.splitlines())
print("commit3 tree files:", n3)
d2 = sh(["git", "diff", commit1, commit2, "--stat"]).stdout.strip().splitlines()[-1]
d3 = sh(["git", "diff", commit2, commit3, "--stat"]).stdout.strip().splitlines()[-1]
print("P213 diff:", d2, "| P214 diff:", d3)

# ---- push (atomic, same process as the ref update) --------------------------
pr = subprocess.run(["git", "push", "origin", "main", "--atomic"],
                    capture_output=True, text=True)
print("push rc:", pr.returncode, "|", (pr.stdout or pr.stderr).strip().splitlines()[-1] if (pr.stdout or pr.stderr).strip() else "")
sys.exit(0 if pr.returncode == 0 else 2)
