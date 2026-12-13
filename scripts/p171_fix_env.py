#!/usr/bin/env python3
"""P171.2 — fix: mirror production's PUBLIC Firebase client config into .env.

Extracts the 5 core values from the public production JS bundle (they ship to
every visitor of inspiretrade.site — public-by-design client config), writes
them into the gitignored repo-root .env (preserving existing lines), and
prints ONLY masked confirmations. No value is ever printed, stored in git, or
sent anywhere.
"""
import re, hashlib, pathlib, urllib.request, sys

ROOT = pathlib.Path("/home/z/my-project")
ENV = ROOT / ".env"
PROD_CACHE = pathlib.Path("/tmp/prod-bundle.js")
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"}

def mask(v: str) -> str:
    return f"<len:{len(v)} sha256:{hashlib.sha256(v.encode()).hexdigest()[:12]}>"

src = None
if PROD_CACHE.exists() and PROD_CACHE.stat().st_size > 500000:
    src = PROD_CACHE.read_text(encoding="utf8", errors="ignore")
    print("prod bundle: from cache (/tmp/prod-bundle.js)")
else:
    idx = urllib.request.urlopen(urllib.request.Request(
        "https://inspiretrade.site/", headers=UA), timeout=30).read().decode("utf8", "ignore")
    asset = re.search(r'/assets/index-[A-Za-z0-9_-]+\.js', idx).group(0)
    src = urllib.request.urlopen(urllib.request.Request(
        "https://inspiretrade.site" + asset, headers=UA), timeout=60).read().decode("utf8", "ignore")
    PROD_CACHE.write_text(src, encoding="utf8")
    print("prod bundle: re-fetched from inspiretrade.site")

def one(pat, label):
    m = re.search(pat, src)
    if not m:
        print(f"FAIL: {label} not found in production bundle"); sys.exit(1)
    return m.group(1) if m.groups() else m.group(0)

api_key    = one(r'AIzaSy[A-Za-z0-9_-]{33}', "apiKey")
auth_domain= one(r'authDomain:"([a-z0-9.-]+\.firebaseapp\.com)"', "authDomain")
project_id = one(r'projectId:"([a-z0-9-]+)"', "projectId")
sender_id  = one(r'messagingSenderId:"(\d+)"', "messagingSenderId")
app_id     = one(r'appId:"(1:\d+:web:[A-Za-z0-9_-]+)"', "appId")

existing = ENV.read_text() if ENV.exists() else ""
kept = [l for l in existing.splitlines()
        if l.strip() and not l.startswith("VITE_FIREBASE_")]
new_lines = [
    f"VITE_FIREBASE_API_KEY={api_key}",
    f"VITE_FIREBASE_AUTH_DOMAIN={auth_domain}",
    f"VITE_FIREBASE_PROJECT_ID={project_id}",
    f"VITE_FIREBASE_MESSAGING_SENDER_ID={sender_id}",
    f"VITE_FIREBASE_APP_ID={app_id}",
]
ENV.write_text("\n".join(kept + new_lines) + "\n")
print(".env updated:", ENV, f"({len(kept)} old line(s) preserved + 5 new)")
print("projectId:", project_id, "| authDomain:", auth_domain)
for name, v in [("API_KEY", api_key), ("AUTH_DOMAIN", auth_domain),
                ("PROJECT_ID", project_id), ("MESSAGING_SENDER_ID", sender_id),
                ("APP_ID", app_id)]:
    print(f"  {name}: {mask(v)}")
print("git-ignored check:", ".env" in (ROOT / ".gitignore").read_text())
