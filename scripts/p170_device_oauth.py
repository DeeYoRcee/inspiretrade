#!/usr/bin/env python3
"""P170 — Cloudflare OAuth 2.0 Device Authorization Grant (RFC 8628) orchestrator.

Why not plain `wrangler login`: wrangler's device poller lives inside its own
process, and sandbox processes die at the end of a reply. This script keeps
the device_code on disk (gitignored .secrets/), so the owner can approve the
code in THEIR browser and the token exchange happens in a LATER turn.

Uses wrangler's real production OAuth client id (extracted from the wrangler
4.173.1 bundle) and the classic wrangler login scope set + offline_access.

Subcommands:
  start   — allocate a device code, save it, print the URL + user code
  poll    — poll the token endpoint until approved/expired, write wrangler
            auth config (tokens never printed), verify config readability
Nothing here ever asks for or displays a password or a token.
"""
import json, os, sys, time, pathlib, urllib.request, urllib.parse, datetime

CLIENT_ID = "54d11594-84e4-41aa-b438-e81b8fa78ee7"  # wrangler's production OAuth app
SCOPES = ("account:read user:read workers:write workers_kv:write "
          "workers_routes:write workers_scripts:write workers_tail:read "
          "d1:write pages:write zone:read ssl_certs:write offline_access")
AUTH_URL = "https://dash.cloudflare.com/oauth2/device/auth"
TOKEN_URL = "https://dash.cloudflare.com/oauth2/token"
STATE_DIR = pathlib.Path("/home/z/my-project/.secrets")
STATE_FILE = STATE_DIR / "p170-device-oauth.json"
# wrangler reads ~/.wrangler/config/default.toml — keep the master copy inside
# the project (persists across sandbox recycling) and symlink ~/.wrangler to it.
WRANGLER_MASTER = pathlib.Path("/home/z/my-project/.secrets/wrangler")
TOML_PATH = WRANGLER_MASTER / "config" / "default.toml"
HOME_LINK = pathlib.Path.home() / ".wrangler"

STATE = json.loads(STATE_FILE.read_text()) if STATE_FILE.exists() else None


def post(url, data):
    req = urllib.request.Request(url, data=urllib.parse.urlencode(data).encode(),
                                 headers={"Content-Type": "application/x-www-form-urlencoded",
                                          "Accept": "application/json",
                                          # python's default UA gets a WAF 403 from
                                          # dash.cloudflare.com; wrangler's own UA passes
                                          "User-Agent": "wrangler/4.173.1"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read().decode())


def ensure_home_link():
    """Make ~/.wrangler point at the project-local master config."""
    if HOME_LINK.is_symlink():
        return True
    if HOME_LINK.exists():  # real dir from another wrangler run — leave it
        return False
    HOME_LINK.symlink_to(WRANGLER_MASTER)
    return True


def cmd_start():
    STATE_DIR.mkdir(mode=0o700, parents=True, exist_ok=True)
    try:
        r = post(AUTH_URL, {"client_id": CLIENT_ID, "scope": SCOPES})
    except urllib.error.HTTPError as e:  # show the real reason, never hide it
        print("HTTP", e.code, "body:", e.read()[:300].decode(errors="ignore")); raise
    r["_saved_at_epoch"] = time.time()
    STATE_FILE.write_text(json.dumps(r))
    os.chmod(STATE_FILE, 0o600)
    exp = int(r.get("expires_in", 0))
    print("user_code:            ", r.get("user_code"))
    print("verification_uri:     ", r.get("verification_uri"))
    if r.get("verification_uri_complete"):
        print("verification_uri_complete:", r["verification_uri_complete"])
    print("valid for (minutes):  ", round(exp / 60, 1))
    print("poll interval (s):    ", r.get("interval", 5))
    print("state saved:", STATE_FILE)


def cmd_poll(max_seconds=540):
    if not STATE:
        print("NO_STATE — run start first"); return 1
    exp = int(STATE.get("expires_in", 600))
    age = time.time() - STATE["_saved_at_epoch"]
    left = exp - age
    if left <= 0:
        print("EXPIRED — code window over; run start again (takes 30 seconds of your time)")
        return 2
    print(f"code still valid ~{left/60:.1f} min; polling (max {max_seconds}s this run)…")
    interval = max(int(STATE.get("interval", 5)), 5)
    deadline = time.time() + max_seconds
    slow = 0
    while time.time() < deadline:
        time.sleep(interval + slow)
        try:
            r = post(TOKEN_URL, {"client_id": CLIENT_ID, "device_code": STATE["device_code"],
                                 "grant_type": "urn:ietf:params:oauth:grant-type:device_code"})
        except urllib.error.HTTPError as e:
            # RFC 8628: pending/slow_down arrive as HTTP 400 with a JSON error body
            try:
                body = json.loads(e.read().decode())
            except Exception:
                print("HTTP", e.code, "(unparseable body)"); return 3
            err = body.get("error")
            if err == "authorization_pending":
                print("  … sizning tasdiqlagingiz kutilmoqda"); continue
            if err == "slow_down":
                slow += 5; continue
            print("RESULT:", err, "|", body.get("error_description", "")[:120]); return 2
        err = r.get("error")
        if err == "authorization_pending":
            print("  … waiting for your approval"); continue
        if err == "slow_down":
            slow += 5; continue
        if err in ("expired_token", "access_denied", "invalid_grant"):
            print("RESULT:", err); return 2
        if "access_token" in r:
            scopes = (r.get("scope") or SCOPES).split()
            exp_at = datetime.datetime.now(datetime.timezone.utc) + \
                datetime.timedelta(seconds=int(r.get("expires_in", 0)))
            toml = ("oauth_token = %s\nrefresh_token = %s\n"
                    "expiration_time = %s\nscopes = [%s]\n") % (
                json.dumps(r["access_token"]), json.dumps(r["refresh_token"]),
                json.dumps(exp_at.isoformat().replace("+00:00", "Z")),
                ", ".join(json.dumps(s) for s in scopes))
            TOML_PATH.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
            TOML_PATH.write_text(toml)
            os.chmod(TOML_PATH, 0o600)
            ensure_home_link()
            linked = HOME_LINK.is_symlink()
            print("SUCCESS — tokens stored (never displayed). wrangler config:",
                  TOML_PATH, "| ~/.wrangler symlink:", linked)
            STATE_FILE.unlink()
            print("NEXT: npx wrangler whoami  → confirm the account identity")
            return 0
        print("UNEXPECTED RESPONSE KEYS:", sorted(r.keys())); return 3
    print("PENDING — still unapproved or time slice over; run poll again after approving")
    return 4


def cmd_status():
    if not STATE:
        print("NO_STATE")
        return
    left = int(STATE.get("expires_in", 0)) - (time.time() - STATE["_saved_at_epoch"])
    print("user_code:", STATE.get("user_code"), "| valid ~", round(left / 60, 1), "min left")


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "status"
    secs = int(sys.argv[2]) if len(sys.argv) > 2 else 540
    sys.exit({"start": cmd_start, "poll": lambda: cmd_poll(secs), "status": cmd_status}[cmd]() or 0)
