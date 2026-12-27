#!/usr/bin/env python3
"""P258 wave E: auth modal layout fixes (14) + forgot-link scope + body lock."""

P = "client/src/pages/AuthPage.tsx"
s = open(P).read()

def rep(old, new, cnt=1):
    global s
    assert s.count(old) >= 1, "MISSING: " + old[:90]
    s = s.replace(old, new, cnt)

# 1. body lock while the overlay is open
rep('''  const [overlayAuth, setOverlayAuth] = useState(false);''',
'''  const [overlayAuth, setOverlayAuth] = useState(false);

  // P259 — lock the homepage behind the auth overlay; the card scrolls instead
  useEffect(() => {
    if (!overlayAuth) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, [overlayAuth]);''', 1)

# 2. overlay card wrapper: 445px mobile, 520px desktop; single frame (no outer panel chrome)
rep('className={overlayAuth ? "authc-neutral relative flex items-center justify-center overflow-hidden rounded-[2rem] bg-[#101112] p-5 shadow-2xl sm:p-8" : "authc-neutral relative flex scroll-mt-16 items-center justify-center overflow-hidden bg-[#101112] p-4 pt-24 sm:p-8 sm:pt-[104px] min-h-dvh"}',
    'className={overlayAuth ? "authc-neutral relative flex max-h-[calc(100dvh-24px)] w-full items-center justify-center overflow-y-auto overscroll-contain rounded-2xl" : "authc-neutral relative flex scroll-mt-16 items-center justify-center overflow-hidden bg-[#101112] p-4 pt-24 sm:p-8 sm:pt-[104px] min-h-dvh"}')

# 3. wrapper width: ~445px mobile, 520px desktop
rep('''            <div className="w-full max-w-md" onClick={(e) => e.stopPropagation()}>
              {authPanelNode}''',
'''            <div className="w-[calc(100%-24px)] max-w-[445px] lg:max-w-[520px]" onClick={(e) => e.stopPropagation()}>
              {authPanelNode}''')

# 4. single-frame padding: one card, 40px on desktop
rep('''              <div className="relative p-6 sm:p-8">''',
'''              <div className="relative p-5 sm:p-6 lg:p-10">''', 1)

# 5. mobile branding: small logo + 20px title
rep('''          <img src="/logo.png" alt="InspireTrade" draggable={false} onDragStart={(e) => e.preventDefault()} onContextMenu={(e) => e.preventDefault()} className="mb-3 h-12 w-auto select-none object-contain" />
          <h2 className="font-display text-xl font-semibold leading-snug text-center">''',
'''          <img src="/logo.png" alt="InspireTrade" draggable={false} onDragStart={(e) => e.preventDefault()} onContextMenu={(e) => e.preventDefault()} className="mb-2 h-6 w-auto select-none object-contain" />
          <h2 className="font-display text-[20px] font-semibold leading-snug text-center">''', 1)

# 6. subtitle hidden on screens shorter than 700px
rep('''                    <p className="mt-1.5 text-sm text-muted-foreground">
                      {mode === "signin"''',
'''                    <p className="authc-hide-short mt-1.5 text-sm text-muted-foreground">
                      {mode === "signin"''', 1)

# 7. inputs: 44px + 16px font (no iOS zoom); focus keeps the field visible
rep('''                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            className="pl-9"
                          />''',
'''                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            onFocus={(e) => e.currentTarget.scrollIntoView({ block: "nearest" })}
                            className="h-11 pl-9 text-base"
                          />''', 1)
rep('''                              value={password}
                              onChange={(e) => setPassword(e.target.value)}
                              className="pl-9 pr-10"
                            />''',
'''                              value={password}
                              onChange={(e) => setPassword(e.target.value)}
                              onFocus={(e) => e.currentTarget.scrollIntoView({ block: "nearest" })}
                              className="h-11 pl-9 pr-10 text-base"
                            />''', 1)
rep('''                              value={promoCode}
                              onChange={(e) => setPromoCode(e.target.value)}
                              className="pl-9"
                            />''',
'''                              value={promoCode}
                              onChange={(e) => setPromoCode(e.target.value)}
                              onFocus={(e) => e.currentTarget.scrollIntoView({ block: "nearest" })}
                              className="h-11 pl-9 text-base"
                            />''', 1)
rep('''                      <Button type="submit" disabled={loading} className="w-full gap-2">''',
'''                      <Button type="submit" disabled={loading} className="h-11 w-full gap-2 text-base">''', 1)
rep('''                    <Button type="button" variant="outline" disabled={googleLoading} onClick={handleGoogleSignIn} className="w-full gap-2.5">''',
'''                    <Button type="button" variant="outline" disabled={googleLoading} onClick={handleGoogleSignIn} className="h-11 w-full gap-2.5">''', 1)

# 8. "Forgot password?" only on Sign in
rep('''                      {mode !== "forgot" && (
                        <div className="space-y-1.5">''',
'''                      {/* P259 — Forgot password lives on Sign in only */}
                      {mode === "signin" && (
                        <div className="space-y-1.5">''', 1)

open(P, "w").write(s)
print("AuthPage OK")

# index.css: short-screen subtitle rule
s = open("client/src/index.css").read()
CSS = '''

/* ================= P259 — auth modal compact rules ================= */
@media (max-height: 700px) {
  .authc-hide-short {
    display: none;
  }
}
'''
if ".authc-hide-short" not in s:
    open("client/src/index.css", "w").write(s + CSS)
    print("index.css OK")
