#!/usr/bin/env python3
"""P73 value-level credential leak sweep (stdlib only).

Scans the whole working tree for RAW credential VALUES (identifier / API key /
API key password). Resolves the credential file like the shell scripts do:
.secrets/capitalcom.env preferred, upload/capitalcom.env.txt fallback. Prints
only booleans and file paths — NEVER the values themselves. Exit code 1 if any
value is found. Excludes the credential file's own directories, node_modules, .git.
"""
import pathlib
import shlex
import sys

ROOT = pathlib.Path("/home/z/my-project")
ENV_CANDIDATES = (ROOT / ".secrets" / "capitalcom.env", ROOT / "upload" / "capitalcom.env.txt")
EXCLUDED = {"upload", ".secrets", "node_modules", ".git", "__pycache__", ".venv", "venv"}
MAX_FILE = 20_000_000
NAMES = ("CAPITAL_IDENTIFIER", "CAPITAL_API_KEY", "CAPITAL_API_PASSWORD")


def unquote(v: str) -> str:
    """Undo bash printf %q storage: 'quoted' form or backslash-escaped form."""
    if len(v) >= 2 and v.startswith("'") and v.endswith("'"):
        return v[1:-1].replace("'\\''", "'")
    try:
        parts = shlex.split(v)
        if parts and len(parts) == 1:
            return parts[0]
    except ValueError:
        pass
    return v


def load_values():
    out = {}
    envf = next((c for c in ENV_CANDIDATES if c.is_file()), None)
    if envf is None:
        return out
    for line in envf.read_text(errors="ignore").splitlines():
        line = line.strip()
        if "=" not in line:
            continue
        name, _, raw = line.partition("=")
        if name not in NAMES:
            continue
        v = unquote(raw.strip())
        if v:
            out[name] = v
    return out


def scan(needle: bytes):
    hits = []
    for p in ROOT.rglob("*"):
        if not p.is_file():
            continue
        if any(part in EXCLUDED for part in p.parts):
            continue
        try:
            if p.stat().st_size > MAX_FILE:
                continue
            if needle in p.read_bytes():
                hits.append(str(p))
        except OSError:
            continue
    return hits


def main() -> int:
    creds = load_values()
    if not creds:
        print("CLEAN — no credential values present to scan (template or missing file)")
        return 0
    leaks = 0
    for name, v in creds.items():
        hits = scan(v.encode("utf-8", "ignore"))
        if hits:
            leaks += 1
            print(f"LEAK {name}: found in {len(hits)} file(s) — paths only, value suppressed:")
            for h in hits[:10]:
                print("   ", h)
        else:
            print(f"CLEAN {name}: 0 hits")
    print("RESULT:", "LEAK DETECTED" if leaks else "CLEAN — 0 working-tree files contain credential values")
    return 1 if leaks else 0


if __name__ == "__main__":
    sys.exit(main())
