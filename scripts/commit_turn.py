#!/usr/bin/env python3
"""Generic atomic commit+push for this turn (same plumbing as p218_commit.py).

Usage: python3 -I scripts/commit_turn.py "<subject>" "<body...>"
Walks the disk, one commit on top of origin/main, pushes origin/main.
Extra positional args after the body are treated as optional 'must exist'
paths to assert in the tree (prefix '-' means must be ABSENT).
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

argv = [a for a in sys.argv[1:]]
subject = argv[0]
body = argv[1]
musts = argv[2:]

sh(["git", "fetch", "origin"], check=False)  # refresh the tracking ref first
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

# P220/P221 lesson: the sandbox disk can transiently re-sync stale files —
# force-remove any '-'-prefixed musts BEFORE building the tree
for m in musts:
    if m.startswith("-"):
        sh(["git", "update-index", "--force-remove", m[1:]], env)

tree = sh(["git", "write-tree"], env).stdout.strip()
print("tree files:", len(sh(["git", "ls-tree", "-r", tree, "--name-only"]).stdout.splitlines()))
for m in musts:
    if m.startswith("-"):
        assert sh(["git", "cat-file", "-e", f"{tree}:{m[1:]}"], check=False).returncode != 0, f"must be absent: {m}"
    else:
        assert sh(["git", "cat-file", "-e", f"{tree}:{m}"], check=False).returncode == 0, f"missing: {m}"

commit = sh(["git", "commit-tree", tree, "-p", BASE, "-m", subject, "-m", body]).stdout.strip()
sh(["git", "update-ref", "refs/heads/main", commit])
print("commit:", commit[:14])

pr = subprocess.run(["git", "push", "origin", "main", "--atomic"], capture_output=True, text=True)
out = (pr.stdout or pr.stderr).strip()
print("push rc:", pr.returncode, "|", out.splitlines()[-1] if out else "")
sys.exit(0 if pr.returncode == 0 else 2)
