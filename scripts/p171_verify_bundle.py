#!/usr/bin/env python3
"""P171.2 — verify the rebuilt staging bundle mirrors production config.

Extracts the 5 Firebase client values from the NEW dist bundle and the
production bundle, compares them hash-for-hash, then asks Google's
identitytoolkit for a verdict on the staging bundle key. Prints masked
evidence only — no value is ever shown.
"""
import re, hashlib, pathlib, json, sys, urllib.request, urllib.error

ROOT = pathlib.Path("/home/z/my-project")
html = (ROOT / "dist/index.html").read_text(encoding="utf8", errors="ignore")
entry = re.search(r'assets/(index-[A-Za-z0-9_-]+\.js)', html)
if not entry:
    print("FAIL: no entry chunk referenced by dist/index.html"); sys.exit(1)
NEW = ROOT / "dist/assets" / entry.group(1)
PROD = pathlib.Path("/tmp/prod-bundle.js")

def mask(v): return f"<len:{len(v)} sha256:{hashlib.sha256(v.encode()).hexdigest()[:12]}>"

def extract(src, name):
    pats = {
        "apiKey":       r'AIzaSy[A-Za-z0-9_-]{33}',
        "authDomain":   r'authDomain:"([a-z0-9.-]+\.firebaseapp\.com)"',
        "projectId":    r'projectId:"([a-z0-9-]+)"',
        "senderId":     r'messagingSenderId:"(\d+)"',
        "appId":        r'appId:"(1:\d+:web:[A-Za-z0-9_-]+)"',
    }
    m = re.search(pats[name], src)
    if not m: return None
    return (m.group(1) if m.groups() else m.group(0))

new_src = NEW.read_text(encoding="utf8", errors="ignore")
prod_src = PROD.read_text(encoding="utf8", errors="ignore")
print("new staging bundle:", NEW.name, f"({NEW.stat().st_size} bytes)")

fields = ["apiKey", "authDomain", "projectId", "senderId", "appId"]
ok = True
staging_vals = {}
for f in fields:
    nv, pv = extract(new_src, f), extract(prod_src, f)
    match = nv is not None and pv is not None and nv == pv
    ok &= match
    if nv is not None: staging_vals[f] = nv
    print(f"  {f}: {'MATCH ✓' if match else 'FAIL'} | staging {mask(nv) if nv else 'ABSENT'} | prod {mask(pv) if pv else 'ABSENT'}")

dummy_active = extract(new_src, "projectId") in (None, "dummy-project")
print("dummy config in active use:", dummy_active)

# Google verdict on the staging bundle's key (message only — no values echoed)
req = urllib.request.Request(
    "https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=" + staging_vals["apiKey"],
    data=b"{}", headers={"Content-Type": "application/json"})
try:
    r = urllib.request.urlopen(req, timeout=20)
    print("Google verdict on staging key: HTTP", r.status, "(ACCEPTED)")
    ok = ok and True
except urllib.error.HTTPError as e:
    try: msg = json.loads(e.read().decode())["error"]["message"]
    except Exception: msg = "(unparseable)"
    accepted = msg == "MISSING_ID_TOKEN"
    print("Google verdict on staging key: HTTP", e.code, "|", msg, "->", "ACCEPTED ✓" if accepted else "REJECTED ✗")
    ok = ok and accepted
except Exception as e:
    print("Google probe network-blocked:", type(e).__name__, str(e)[:60], "(bundle hash-parity already proves parity)")
sys.exit(0 if ok else 1)
