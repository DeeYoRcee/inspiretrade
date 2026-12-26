#!/usr/bin/env python3
"""P256/overlay: Login & Get Traded open the auth card as an overlay on the
homepage (no navigation, no background grid/starfield/playground layers)."""
import re

P = "client/src/pages/AuthPage.tsx"
s = open(P).read()

# ---------- 1. state ----------
anchor = '  const [authOpen, setAuthOpen] = useState<null | Mode>(null);'
assert anchor in s
s = s.replace(anchor, anchor + '\n  // P256 (owner) — when the auth card is opened from the public homepage\n  // (Login / Get Traded), it renders as a floating overlay ON TOP of the\n  // homepage instead of replacing it with the two-column layout.\n  const [overlayAuth, setOverlayAuth] = useState(false);', 1)

# ---------- 2. homepage handlers open the overlay ----------
rep_old = '''        onLogin={() => gotoMode("signin")}
        onSignup={() => gotoMode("signup")}'''
assert s.count(rep_old) == 1
s = s.replace(rep_old, '''        onLogin={() => { setOverlayAuth(true); gotoMode("signin"); }}
        onSignup={() => { setOverlayAuth(true); gotoMode("signup"); }}''', 1)

# ---------- 3. extract the auth panel JSX into a standalone node ----------
start_marker = "      {authOpen ? ("
i = s.index(start_marker)
j = s.index("      ) : (", i)
panel_body = s[i + len(start_marker):j]
# overlay-aware adjustments inside the panel body
panel_body = panel_body.replace(
    'className="authc-neutral relative flex scroll-mt-16 items-center justify-center overflow-hidden bg-[#101112] p-4 pt-24 sm:p-8 sm:pt-[104px] min-h-dvh"',
    'className={overlayAuth ? "authc-neutral relative flex items-center justify-center overflow-hidden rounded-[2rem] bg-[#101112] p-5 shadow-2xl sm:p-8" : "authc-neutral relative flex scroll-mt-16 items-center justify-center overflow-hidden bg-[#101112] p-4 pt-24 sm:p-8 sm:pt-[104px] min-h-dvh"}', 1)
panel_body = panel_body.replace(
    '        <AuthCineBackdrop reduced={reduced} />\n        <Particles reduced={reduced} />',
    '        {!overlayAuth && <AuthCineBackdrop reduced={reduced} />}\n        {!overlayAuth && <Particles reduced={reduced} />}', 1)
panel_body = panel_body.replace(
    'className="absolute right-4 top-16 z-20 flex h-8 w-8 items-center justify-center rounded-full border border-border/50 bg-background/60 text-muted-foreground backdrop-blur transition-colors hover:border-primary/50 hover:text-primary sm:right-8"',
    'className={`absolute ${overlayAuth ? "right-3 top-3" : "right-4 top-16"} z-20 flex h-8 w-8 items-center justify-center rounded-full border border-border/50 bg-background/60 text-muted-foreground backdrop-blur transition-colors hover:border-primary/50 hover:text-primary ${overlayAuth ? "" : "sm:right-8"}`}', 1)
panel_body = panel_body.replace(
    'onClick={() => setAuthOpen(null)}',
    'onClick={() => { setAuthOpen(null); setOverlayAuth(false); }}', 1)

node_def = ('  // P256 — the auth panel extracted as a node so it can render both in the\n'
            '  // two-column layout and as the homepage overlay card.\n'
            '  const authPanelNode = (' + panel_body + '  );\n\n')
s = s[:i] + "      {authOpen ? authPanelNode : (" + s[j + len("      ) : ("):]

# ---------- 4. overlay return before the early homepage return ----------
early_anchor = "  // P242 two-column panel layout renders UNCHANGED the moment Log In /"
assert early_anchor in s
overlay_branch = '''  // P256 (owner) — Login / Get Traded from the homepage: the auth card floats
  // OVER the homepage (dimmed + blurred backdrop). No navigation, no grids.
  if (overlayAuth) {
    return (
      <div className="relative">
        <AgenciyClone
          reduced={reduced}
          onLogin={() => { setOverlayAuth(true); gotoMode("signin"); }}
          onSignup={() => { setOverlayAuth(true); gotoMode("signup"); }}
        />
        <div
          className="fixed inset-0 z-[90] overflow-y-auto bg-black/70 backdrop-blur-md"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setAuthOpen(null);
              setOverlayAuth(false);
            }
          }}
        >
          <div className="flex min-h-dvh items-center justify-center p-4 pt-20">
            <div className="w-full max-w-md" onClick={(e) => e.stopPropagation()}>
              {authPanelNode}
            </div>
          </div>
        </div>
      </div>
    );
  }

'''
s = s.replace(early_anchor, overlay_branch + early_anchor, 1)

open(P, "w").write(s)
assert "authPanelNode" in s and s.count("authPanelNode") >= 3
print("AuthPage overlay OK")
