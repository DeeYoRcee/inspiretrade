#!/usr/bin/env python3
"""PHASE 107.1 — merge an OFFICIALLY downloaded ads.txt into the deployed one.

Usage: python3 scripts/merge-ads-txt.py <downloaded-ads.txt>

Rules (PHASE 107.1 requirements):
- PRESERVES every existing line of client/public/ads.txt (never removes or
  reorders a seller).
- Appends the downloaded file's RECORD lines verbatim (exact bytes of each
  record — no invented or modified seller IDs).
- Deduplicates only byte-identical record lines (a record already present is
  not appended twice); comments/blank lines from the source are skipped
  (our own header comment stays authoritative).
- Refuses to run on a file containing no records at all, so the deployed
  ads.txt can never be silently emptied.

Exit codes: 0 ok, 1 usage, 2 unreadable source, 3 source has no records.
"""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TARGET = ROOT / "client" / "public" / "ads.txt"


def is_record(line: str) -> bool:
    s = line.strip()
    return bool(s) and not s.startswith("#")


def merge(source_text: str, target_text: str) -> tuple[str, int]:
    """Return (merged_text, appended_count)."""
    src_records = [ln.rstrip("\n") for ln in source_text.splitlines() if is_record(ln)]
    if not src_records:
        raise ValueError("source contains no ads.txt records")
    existing = target_text.splitlines()
    existing_records = {ln.strip() for ln in existing if is_record(ln)}
    out = list(existing)
    appended = 0
    block_started = False
    for rec in src_records:
        if rec.strip() in existing_records:
            continue  # byte-identical record already present — never duplicate
        if not block_started:
            if out and out[-1].strip():
                out.append("")  # single blank separator before the appended block
            out.append("# PHASE 107.2 — appended verbatim from the official")
            out.append("# Yandex partner-dashboard ads.txt (owner-downloaded)")
            block_started = True
        out.append(rec)
        existing_records.add(rec.strip())
        appended += 1
    merged = "\n".join(out).rstrip("\n") + "\n"
    return merged, appended


def main() -> int:
    if len(sys.argv) != 2:
        print(__doc__)
        return 1
    src = Path(sys.argv[1])
    try:
        source_text = src.read_text(encoding="utf-8")
    except OSError as e:
        print(f"cannot read {src}: {e}")
        return 2
    target_text = TARGET.read_text(encoding="utf-8") if TARGET.exists() else ""
    try:
        merged, n = merge(source_text, target_text)
    except ValueError as e:
        print(f"REFUSED: {e} (nothing appended)")
        return 3
    TARGET.write_text(merged, encoding="utf-8")
    print(f"OK: {n} record(s) appended to {TARGET}")
    print(TARGET.read_text(encoding="utf-8"))
    return 0


if __name__ == "__main__":
    sys.exit(main())
