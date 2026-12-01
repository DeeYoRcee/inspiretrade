#!/usr/bin/env bash
# P73 — Secure credential entry for Capital.com Demo API audit.
# Run THIS SCRIPT YOURSELF in a terminal (silent prompts; secrets are never echoed,
# never pasted in chat, never shown in logs).
# Writes to .secrets/capitalcom.env (normal filesystem — real chmod 600 enforced;
# directory added to .gitignore). Falls back to upload/capitalcom.env.txt only if the
# .secrets mode cannot be verified — note: the sandbox upload volume (FUSE ossfs)
# forces mode 777 and chmod is a no-op there; gitignore still protects that path.
set -u
umask 077                          # anything this script creates is 600 regardless of umask
DIR="/home/z/my-project"           # sandbox repo root; adjust if running locally
SECF="$DIR/.secrets/capitalcom.env"
FALLBACK="$DIR/upload/capitalcom.env.txt"
mkdir -p "$DIR/upload" "$DIR/.secrets" 2>/dev/null || true
chmod 700 "$DIR/.secrets" 2>/dev/null || true

read -r -p "Capital.com LOGIN / identifier (email): " IDENT
while [ -z "$IDENT" ]; do read -r -p "Required. LOGIN / identifier (email): " IDENT; done
read -r -s -p "API KEY (X-CAP-API-KEY, shown once in Settings; input hidden): " KEY; echo
while [ -z "$KEY" ]; do read -r -s -p "Required. API KEY (input hidden): " KEY; echo; done
read -r -s -p "API KEY PASSWORD (input hidden): " PW; echo
while [ -z "$PW" ]; do read -r -s -p "Required. API KEY PASSWORD (input hidden): " PW; echo; done

TARGET=""
printf 'CAPITAL_IDENTIFIER=%q\nCAPITAL_API_KEY=%q\nCAPITAL_API_PASSWORD=%q\n' "$IDENT" "$KEY" "$PW" > "$SECF"
chmod 600 "$SECF" 2>/dev/null || true
if [ "$(stat -c '%a' "$SECF" 2>/dev/null)" = "600" ]; then
  TARGET="$SECF"
else
  # mode could not be enforced (special mount) — use the gitignored upload fallback
  printf 'CAPITAL_IDENTIFIER=%q\nCAPITAL_API_KEY=%q\nCAPITAL_API_PASSWORD=%q\n' "$IDENT" "$KEY" "$PW" > "$FALLBACK"
  chmod 600 "$FALLBACK" 2>/dev/null || true
  TARGET="$FALLBACK"
  echo "NOTE: .secrets mode could not be enforced; wrote to the upload fallback instead."
fi
rm -f "$SECF" 2>/dev/null || true   # never leave an unverified-mode copy behind
echo "Written to $TARGET (single credential source; scripts auto-detect it)."
if git -C "$DIR" check-ignore -q "$TARGET" 2>/dev/null; then
  echo "gitignore: confirmed — the file will never be committed."
else
  echo "WARNING: could not confirm gitignore — check .gitignore before proceeding."
fi