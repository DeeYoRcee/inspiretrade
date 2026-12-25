#!/usr/bin/env bash
# P73 — Secure credential entry for Capital.com Demo API audit.
# Run THIS SCRIPT YOURSELF in your own terminal (or via the sandbox upload channel).
# Secrets are read with silent prompts (no echo) and written ONLY to
# upload/capitalcom.env.txt — which is gitignored (verified: upload/, *.env, .env in .gitignore).
# Nothing is printed, logged, or committed. The file is never shown in chat.
set -u
DIR="/home/z/my-project"           # sandbox repo root; adjust if running locally
OUT="$DIR/upload/capitalcom.env.txt"
mkdir -p "$DIR/upload" 2>/dev/null || true

read -r -p "Capital.com LOGIN / identifier (email): " IDENT
read -r -s -p "API KEY (X-CAP-API-KEY, shown once in Settings): " KEY; echo
read -r -s -p "API KEY PASSWORD (the key's custom password): " PW; echo

printf 'CAPITAL_IDENTIFIER=%q\nCAPITAL_API_KEY=%q\nCAPITAL_API_PASSWORD=%q\n' "$IDENT" "$KEY" "$PW" > "$OUT"
chmod 600 "$OUT" 2>/dev/null || true
echo "Written to $OUT (gitignored). Verify: git check-ignore -v $OUT"
