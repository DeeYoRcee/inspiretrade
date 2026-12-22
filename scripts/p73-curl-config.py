#!/usr/bin/env python3
"""P73 — emit a curl --config stream on stdout (stdlib only).

Purpose: secrets must never appear in process command-line arguments (visible via ps).
This helper reads the API key, session tokens and the POST /session payload fields
from environment variables or nothing at all, builds the curl config in memory, and
writes it to stdout. The caller pipes it into:  curl ... --config -
Method and URL come from argv — they contain no secrets.

Env vars used:
  CAPITAL_API_KEY   -> header X-CAP-API-KEY
  P73_CST           -> header CST           (session token, memory only)
  P73_SEC           -> header X-SECURITY-TOKEN (session token, memory only)
  P73_JSON_ID       -> identifier field of the POST /session payload
  P73_JSON_PW       -> password field of the POST /session payload
"""
import json
import os
import sys


def cfg_escape(s: str) -> str:
    """Escape for a double-quoted curl-config value (curl unescapes \\ and \")."""
    return s.replace("\\", "\\\\").replace('"', '\\"')


def main() -> None:
    method = sys.argv[1] if len(sys.argv) > 1 else "GET"
    url = sys.argv[2] if len(sys.argv) > 2 else ""
    lines = [f'request = "{cfg_escape(method)}"']
    if url:
        lines.append(f'url = "{cfg_escape(url)}"')
    api_key = os.environ.get("CAPITAL_API_KEY", "")
    if api_key:
        lines.append(f'header = "X-CAP-API-KEY: {cfg_escape(api_key)}"')
    cst = os.environ.get("P73_CST", "")
    sec = os.environ.get("P73_SEC", "")
    if cst:
        lines.append(f'header = "CST: {cfg_escape(cst)}"')
    if sec:
        lines.append(f'header = "X-SECURITY-TOKEN: {cfg_escape(sec)}"')
    json_id = os.environ.get("P73_JSON_ID", "")
    json_pw = os.environ.get("P73_JSON_PW", "")
    if json_id or json_pw:
        body = json.dumps({
            "identifier": json_id,
            "password": json_pw,
            "encryptedPassword": False,
        })
        lines.append(f'data = "{cfg_escape(body)}"')
        lines.append('header = "Content-Type: application/json"')
    sys.stdout.write("\n".join(lines) + "\n")


if __name__ == "__main__":
    main()
