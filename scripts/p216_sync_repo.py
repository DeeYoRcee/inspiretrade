#!/usr/bin/env python3
"""P216 — sync origin/main to the VERIFIED worktree reality + P213/P214 commits.

The sandbox git-restore left origin/main's tree a two-generation hybrid (the
live deploy works, but large parts of the tracked tree are stale — e.g.
shared/xp.ts, shared/cosmetics.ts and the xp/p102/p104 test files are absent
from HEAD while the worktree's copies are the tested modern state: tsc clean,
1419/1472 offline tests pass, production build green).

This script rebuilds the branch via git plumbing (immune to the stale-index
stat trap that silently produced the 1230-file f73dc52 sweep):

  commit 1 (P216) : tree = full worktree reality (tracked-modified + the
                     selected untracked files), minus database.rules.json and
                     the P213/P214 test files (reserved for their own commits).
  commit 2 (P213) : + tests/p213-risk-matrix.test.ts
                     message: "P213: audit and validate prop risk enforcement"
  commit 3 (P214) : + database.rules.json (strict VIP validators)
                     + tests/p214-vip-rules.test.ts
                     message: "P214: audit VIP entitlements and subscription expiration"

Exclusions from commit 1: .p168keep/** (quarantine copies), client/src/bannerharness.tsx
(broken half-harness, imported by nothing). PartnerSection.tsx IS included —
tracked PartnerPage.tsx imports it.
"""
import subprocess, sys, os, json, tempfile

REPO = "/home/z/my-project"
os.chdir(REPO)

def sh(args, env=None):
    r = subprocess.run(args, capture_output=True, text=True, env={**os.environ, **(env or {})})
    if r.returncode != 0:
        print("CMD FAIL:", " ".join(args), "\n", r.stderr[-800:])
        sys.exit(1)
    return r.stdout

def sh_ok(args, env=None):
    r = subprocess.run(args, capture_output=True, text=True, env={**os.environ, **(env or {})})
    return r.returncode == 0

# ---- 1. enumerate worktree reality -----------------------------------------
raw = sh(["git", "status", "--porcelain", "-uall", "-z"])
entries = [e for e in raw.split("\0") if e]
paths = []  # (path, status)
i = 0
while i < len(entries):
    e = entries[i]
    st, p = e[:2], e[3:]
    if st.startswith("R") or st.startswith("C"):
        i += 1  # skip the rename target recorded right after
    paths.append((p, st))
    i += 1

SKIP_PREFIXES = (".p168keep/", "download/", "upload/")
SKIP_EXACT = {
    "client/src/bannerharness.tsx",
    "tests/p213-risk-matrix.test.ts",   # reserved for the P213 commit
    "tests/p214-vip-rules.test.ts",     # reserved for the P214 commit
    "database.rules.json",              # reserved for the P214 commit
}
include, remove = [], []
for p, st in paths:
    if any(p.startswith(x) for x in SKIP_PREFIXES) or p in SKIP_EXACT:
        if st.strip() in ("D", "AD", "MD"):
            remove.append(p)
        continue
    if st.strip() == "D":
        remove.append(p)
    else:
        include.append(p)

print(f"status entries: {len(paths)}, include: {len(include)}, remove: {len(remove)}")

# ---- 2. commit 1 — the P216 sync -------------------------------------------
tmpidx = tempfile.mktemp()
env = {"GIT_INDEX_FILE": tmpidx}
BASE = sh(["git", "rev-parse", "origin/main"]).strip()
print("BASE:", BASE[:12])
sh(["git", "read-tree", BASE])
BLOB = {}
skipped = []
for p in include:
    if os.path.isdir(p) and not os.path.isfile(p):
        skipped.append(p)  # submodule gitlink — the base tree already carries it
        continue
    b = sh(["git", "hash-object", "-w", "--", p]).strip()
    BLOB[p] = b
    sh(["git", "update-index", "--add", "--cacheinfo", f"100644,{b},{p}"], env)
for p in remove:
    sh(["git", "update-index", "--force-remove", p], env)
# make sure the reserved paths exist at HEAD's state in this tree (they do —
# nothing to do: we simply did not stage them, and read-tree started from HEAD)
print("skipped-dirs:", len(skipped))
tree1 = sh(["git", "write-tree"], env).strip()
msg1 = subprocess.run(["git", "log", "-1", "--format=%B", "HEAD"], capture_output=True, text=True).stdout
commit1 = sh(["git", "commit-tree", tree1, "-p", BASE, "-m",
    "P216: sync the repo tree to the verified worktree reality + owner fixes + trader levels 40-50",
    "-m",
    "The sandbox git-restore left origin/main a two-generation hybrid: the live deploy works, "
    "but the tracked tree is stale for large parts (shared/xp.ts, shared/cosmetics.ts, the "
    "xp/p102/p104 test files and others were absent or ancient while the worktree carries the "
    "tested modern state — tsc clean, 1419/1472 offline tests pass, production build green). "
    "This commit makes origin/main match the verified worktree, plus the owner's batch: "
    "1) TitlesPage — hiding a title revoked OWNERSHIP (ownedIds derived from the "
    "visibility-filtered strip), so a hidden COLLECTOR/VIP/award lost its toggle forever; "
    "ownership now derives from the raw entitlements. "
    "2) PremiumNudge floated over the phone tab bar — lifted above it on mobile. "
    "3) DrawingCanvas snap-flash ring had NO blink timer — the ~1s quote redraws repainted a "
    "stale ring forever (the 'mysterious blue dot appearing by itself'); it now blinks 260ms. "
    "4) Trader levels 40-50 (owner): 40-49 = 3 of EACH case type, level 50 = 4 of each; "
    "REWARD_SCHEDULE_MAX_LEVEL 39->50; the level prop reward accounts now carry the REAL "
    "2-Step ruleset (daily 3%, maxDD 6%, target 10%->5%, split 80, kind 2step) instead of "
    "DEFAULT_PROP_RULES (daily 5/maxDD 10, kind null). "
    "5) Dedicated backgrounds 41-49: Lamborghini/Mercedes/BMW profile wallpapers + the "
    "Gold/Aurora/Nebula/Obsidian/Frost/Quantum terminal video band + COSMETIC_GIFTS_BY_LEVEL rows. "
    "API bundle rebuilt (api/rewards/claim.js)."]).strip()
sh(["git", "update-ref", "refs/heads/main", commit1])
print("commit1:", commit1[:12])

# ---- 3. commit 2 — P213 ------------------------------------------------------
sh(["git", "read-tree", commit1], env)
b = sh(["git", "hash-object", "-w", "tests/p213-risk-matrix.test.ts"]).strip()
sh(["git", "update-index", "--add", "--cacheinfo", f"100644,{b},tests/p213-risk-matrix.test.ts"], env)
tree2 = sh(["git", "write-tree"], env).strip()
commit2 = sh(["git", "commit-tree", tree2, "-p", commit1,
    "-m", "P213: audit and validate prop risk enforcement",
    "-m",
    "Full prop risk-engine audit (report in the phase thread). The engine is transactional and "
    "server-authoritative; this commit adds the owner's BOUNDARY TEST MATRIX as a permanent "
    "regression suite (tests/p213-risk-matrix.test.ts, 25 cases, all PASS): daily loss 2.99/3.00/3.01%, "
    "maxDD 5.99/6.00/6.01% (static, starting-balance anchored), step-1 target 9.99/10.00/10.01%, "
    "step-2 4.99/5.00/5.01% (5% of the ORIGINAL balance via targetBaseBalance), multi-position "
    "floating sums, UTC day re-anchor, min-days gate, phase-2 transition exactly-once, and the "
    "structural server guarantees (runTransaction everywhere, tradeBlockReason inside placeOrder, "
    "server quotes drive risk math). No financial formula changed."]).strip()
sh(["git", "update-ref", "refs/heads/main", commit2])
print("commit2:", commit2[:12])

# ---- 4. commit 3 — P214 ------------------------------------------------------
sh(["git", "read-tree", commit2], env)
b = sh(["git", "hash-object", "-w", "database.rules.json"]).strip()
sh(["git", "update-index", "--add", "--cacheinfo", f"100644,{b},database.rules.json"], env)
b = sh(["git", "hash-object", "-w", "tests/p214-vip-rules.test.ts"]).strip()
sh(["git", "update-index", "--add", "--cacheinfo", f"100644,{b},tests/p214-vip-rules.test.ts"], env)
tree3 = sh(["git", "write-tree"], env).strip()
commit3 = sh(["git", "commit-tree", tree3, "-p", commit2,
    "-m", "P214: audit VIP entitlements and subscription expiration",
    "-m",
    "Full VIP audit (report in the phase thread). CRITICAL fixed: users/$uid/profile is "
    "client-writable and ceo/vip/premiumUntil/usernameCap/premiumInterval had NO .validate — "
    "any signed-in user could write profile.ceo=true and isVipActive() grants full Premium "
    "timelessly. Strict-equality validators now make all five fields client-IMMUTABLE (create, "
    "change AND delete blocked); every server writer uses the Admin SDK which bypasses rules. "
    "REQUIRES `firebase deploy --only database` (project inspiretradez-7f020) — the CLI is not "
    "available in this sandbox, so the rules fix is committed but NOT yet deployed to Firebase. "
    "Also documented (no change, minimal-patch policy): no cron expires VIP (reactive via "
    "/api/whop verify + per-request isVipActive gates); multi-chart layouts and dashboard themes "
    "remain client-gated cosmetics; dead Rampex vip-grant path; server ?action=plans is the "
    "legacy 2-plan catalog while the UI sells the 6-combo client catalog."]).strip()
sh(["git", "update-ref", "refs/heads/main", commit3])
print("commit3:", commit3[:12])

# ---- 5. verification ---------------------------------------------------------
for pair, label in (((commit3, commit2), "P214 commit"), ((commit2, commit1), "P213 commit")):
    d = sh(["git", "diff", pair[1], pair[0], "--stat"])
    print(f"--- {label} diff:", d.strip().splitlines()[-1] if d.strip() else "empty")
d = sh(["git", "diff", "HEAD~0", commit3, "--stat"]) if False else ""
overall = sh(["git", "diff", "86e2ae679c90638816455ef91ded8345b156ee3c", commit3, "--stat"])
lines = overall.strip().splitlines()
print("--- total vs old HEAD:", lines[-1] if lines else "?")
json.dump({"commit1": commit1, "commit2": commit2, "commit3": commit3},
          open("/tmp/p216_commits.json", "w"))
print("OK")
