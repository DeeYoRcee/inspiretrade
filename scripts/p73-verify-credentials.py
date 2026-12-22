#!/usr/bin/env python3
"""P73 — structure-only credential verification (local checks only; NO network).

Checks ONLY: which credential file exists (.secrets preferred, upload fallback),
file mode, gitignore/tracking status, and that the three required variables are
present and non-empty. NEVER prints, decodes, or echoes any value. Exit 0 = ready.
"""
import pathlib
import subprocess
import sys

ROOT = pathlib.Path("/home/z/my-project")
ENVF = ROOT / ".secrets" / "capitalcom.env"
FALLBACK = ROOT / "upload" / "capitalcom.env.txt"
NAMES = ("CAPITAL_IDENTIFIER", "CAPITAL_API_KEY", "CAPITAL_API_PASSWORD")


def pick():
    if ENVF.is_file():
        return ENVF, "preferred (.secrets — normal filesystem, chmod 600 enforced)"
    if FALLBACK.is_file():
        return FALLBACK, "fallback (upload ossfs volume — mode not enforceable there)"
    return None, "missing"


def main() -> int:
    path, loc = pick()
    if path is None:
        print("STATUS: BLOCKED — no credential file yet (.secrets/capitalcom.env or upload/capitalcom.env.txt)")
        return 1
    print(f"STATUS: file found: {path}")
    print(f"location: {loc}")
    mode = oct(path.stat().st_mode & 0o777)
    note = "" if mode == "0o600" else "  (ossfs mount may force 777 — acceptable with gitignore + value sweep)"
    print(f"mode: {mode}{note}")
    gi = subprocess.run(["git", "-C", str(ROOT), "check-ignore", "-q", str(path)]).returncode == 0
    print("gitignored:", gi)
    tracked = subprocess.run(
        ["git", "-C", str(ROOT), "ls-files", "--error-unmatch", str(path)],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    ).returncode == 0
    print("git-tracked (must be False):", tracked)
    found = {}
    for i, line in enumerate(path.read_text(errors="ignore").splitlines(), 1):
        s = line.strip()
        if not s or s.startswith("#"):
            continue
        if "=" not in s:
            print(f"note: line {i} is not KEY=VALUE (content suppressed)")
            continue
        key, _, val = s.partition("=")
        key = key.strip()
        if key in NAMES:
            # existence + non-empty only; the value itself is never used further
            found[key] = len(val.strip()) > 0
    ok = True
    for name in NAMES:
        present = name in found
        nonempty = found.get(name, False)
        print(f"{name}: present={present} non-empty={nonempty}")
        ok = ok and present and nonempty
    print("RESULT:", "READY (structure only — values never displayed)" if ok
          else "NOT READY — all three values must exist and be non-empty")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
