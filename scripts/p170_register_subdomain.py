#!/usr/bin/env python3
"""P170 — register the account's workers.dev subdomain via the Cloudflare API.

Reads the OAuth token from the wrangler config (never prints it). Scope
workers_scripts:write covers PUT /accounts/{id}/workers/subdomain.
Only touches the account's workers.dev preview subdomain — no zones, no DNS,
no routes. Idempotent: a 409/name-taken or already-set response is reported.
"""
import json, sys, pathlib, urllib.request

TOML = pathlib.Path("/home/z/my-project/.secrets/wrangler/config/default.toml")
ACCOUNT_ID = "74a67c006c037ebcfe4f03cb797297bd"
API = "https://api.cloudflare.com/client/v4"

tok = dict(
    (line.split("=", 1)[0].strip(), line.split("=", 1)[1].strip())
    for line in TOML.read_text().splitlines() if "=" in line
)
token = json.loads(tok["oauth_token"].strip())

def call(method, path, body=None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(API + path, data=data, method=method,
        headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json",
                 "User-Agent": "wrangler/4.173.1"})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.status, json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read().decode())

name = sys.argv[1] if len(sys.argv) > 1 else "inspiretrade"
code, r = call("PUT", f"/accounts/{ACCOUNT_ID}/workers/subdomain", {"subdomain": name})
ok = bool(r.get("success"))
print("PUT subdomain", name, "->", code, "| success:", ok)
if not ok:
    print("errors:", r.get("errors"))
    sys.exit(1)
print("subdomain:", (r.get("result") or {}).get("subdomain"))
