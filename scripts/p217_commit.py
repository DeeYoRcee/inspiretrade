#!/usr/bin/env python3
"""P217 turn — single atomic commit + push of the disk reality (P216 phase).

Same plumbing approach as scripts/p216_sync_repo2.py (the sandbox index is
unreliable): filesystem-walk tree, one commit on top of origin/main, push.
Commit message per the owner's brief:
  P216: add prop payout celebration and certificates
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
        if p.endswith((".log", ".DS_Store", ".tmp")):
            continue
        if sh(["git", "check-ignore", "-q", p], check=False).returncode == 0:
            continue
        b = sh(["git", "hash-object", "-w", "--", p]).stdout.strip()
        sh(["git", "update-index", "--add", "--cacheinfo", f"100644,{b},{p}"], env)
        count += 1
print("staged files:", count)

tree = sh(["git", "write-tree"], env).stdout.strip()
n = len(sh(["git", "ls-tree", "-r", tree, "--name-only"]).stdout.splitlines())
print("tree files:", n)
for must in ["client/src/components/wallet/PayoutApprovedModal.tsx",
             "client/src/pages/PayoutCertificatePage.tsx",
             "shared/cosmetics.ts",
             "tests/p216-payout-celebration.test.ts",
             "tests/p217-rules-deploy-check.test.ts"]:
    assert sh(["git", "cat-file", "-e", f"{tree}:{must}"], check=False).returncode == 0, f"missing {must}"

commit = sh(["git", "commit-tree", tree, "-p", BASE,
    "-m", "P216: add prop payout celebration and certificates",
    "-m",
    "Audit finding: the P99.4 approval modal could NEVER fire — it filtered "
    "notification category 'payout' while the settlement writes 'wallet' (P155 "
    "keeps 'wallet'), so traders never saw the celebration. Reworked per the "
    "owner's brief: PAYOUT APPROVED! / Congratulations, Trader! / Your hard "
    "work has paid off. / PAYOUT APPROVED TO BALANCE / +$X.XX / Added to your "
    "InspireTrade Wallet. + gold particle celebration (existing framer-motion, "
    "reduced-motion safe) + Certificate / Close buttons; the exactly-once "
    "acknowledgement (certSeenAt+readAt on the RTDB notification) is unchanged. "
    "The certificate sheet now reads INSPIRETRADE PAYOUT CERTIFICATE and carries "
    "the Prop account type, Account size, the APPROVAL date (paidAt) and the "
    "verified-payout statement — both the live sheet and the PNG/PDF export "
    "sheet. Certificate signature reads 'CEO & Founder' only (DeeYoRcee_Inspire "
    "words removed; the signature artwork stays). The 41-49 per-level background "
    "gifts (Lamborghini/Mercedes/BMW profile wallpapers + Gold/Aurora/Nebula/"
    "Obsidian/Frost/Quantum terminal band) are removed from the level rewards "
    "per the owner; Mountains@40 and Blindfold@50 stay. Server settlement chain "
    "untouched (transitionPayout + creditPayoutOnce exactly-once + ledger). "
    "Tests: p216-payout-celebration (12 PASS, structural + pure matrix) and "
    "p217-rules-deploy-check (2 PASS — firebase.json/.firebaserc target "
    "inspiretradez-7f020, the five P214 validators are in the deployable "
    "database.rules.json; the actual `firebase deploy --only database` CANNOT "
    "run from this sandbox: no credentials, CLI answers 'Failed to "
    "authenticate, have you run firebase login?' — the owner must run it)."
    ]).stdout.strip()
sh(["git", "update-ref", "refs/heads/main", commit])
print("commit:", commit[:14])

pr = subprocess.run(["git", "push", "origin", "main", "--atomic"],
                    capture_output=True, text=True)
out = (pr.stdout or pr.stderr).strip()
print("push rc:", pr.returncode, "|", out.splitlines()[-1] if out else "")
sys.exit(0 if pr.returncode == 0 else 2)
