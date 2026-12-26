#!/usr/bin/env python3
"""Rebuild the auth panel node cleanly (presentation only — handlers reused)."""

P = "client/src/pages/AuthPage.tsx"
s = open(P).read()

# ---------- 1. remove the truncated garbage panel region ----------
start_marker = '      {/* ================= AUTH PANEL (right) ================================ */}'
pg_marker = "/* P190 R5b"
i = s.index(start_marker)
idx_pg = s.index(pg_marker, i)
j = s.rindex("      ) : (", i, idx_pg)
s = s[:i] + '''      {/* ================= AUTH PANEL (right) ================================ */}
      {authOpen ? (
        authPanelNode
''' + s[j:]

# ---------- 2. insert the rebuilt panel node before the overlay return ----------
ov_anchor = "  // P256 (owner) — Login / Get Traded from the homepage: the auth card floats"
assert ov_anchor in s
node = '''  // P256 — auth panel rebuilt as a standalone node (the same handlers and
  // state as before — handleSubmit / handleGoogleSignIn / mode — reused).
  const authPanelNode = (
    <motion.div
      id="auth-panel"
      initial={{ opacity: 0, x: 44 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      className={overlayAuth ? "authc-neutral relative flex items-center justify-center overflow-hidden rounded-[2rem] bg-[#101112] p-5 shadow-2xl sm:p-8" : "authc-neutral relative flex scroll-mt-16 items-center justify-center overflow-hidden bg-[#101112] p-4 pt-24 sm:p-8 sm:pt-[104px] min-h-dvh"}
    >
      {!overlayAuth && <AuthCineBackdrop reduced={reduced} />}
      {!overlayAuth && <Particles reduced={reduced} />}
      <button
        type="button"
        onClick={() => { setAuthOpen(null); setOverlayAuth(false); }}
        aria-label="Close"
        className={`absolute ${overlayAuth ? "right-3 top-3" : "right-4 top-16"} z-20 flex h-8 w-8 items-center justify-center rounded-full border border-border/50 bg-background/60 text-muted-foreground backdrop-blur transition-colors hover:border-primary/50 hover:text-primary ${overlayAuth ? "" : "sm:right-8"}`}
      >
        <X className="h-4 w-4" />
      </button>
      <motion.div
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: "easeOut" }}
        className="relative z-10 w-full max-w-md"
      >
        <div className="mb-6 flex flex-col items-center lg:hidden">
          <img src="/logo.png" alt="InspireTrade" draggable={false} onDragStart={(e) => e.preventDefault()} onContextMenu={(e) => e.preventDefault()} className="mb-3 h-12 w-auto select-none object-contain" />
          <h2 className="font-display text-xl font-semibold leading-snug text-center">
            Everything About Trading.<br /><span className="text-muted-foreground">All in One Place.</span>
          </h2>
        </div>
        <AuthTiltCard reduced={reduced}>
          <div className="authc-frame shadow-2xl">
            <div className="authc-inner">
              <div className="relative p-6 sm:p-8">
                <div className="hidden lg:flex items-center gap-2.5 mb-6">
                  <img src="/logo.png" alt="InspireTrade" draggable={false} onDragStart={(e) => e.preventDefault()} onContextMenu={(e) => e.preventDefault()} className="h-8 w-auto select-none object-contain" />
                </div>
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={mode}
                    initial={reduced ? undefined : { opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reduced ? undefined : { opacity: 0, y: -12 }}
                    transition={{ duration: 0.22, ease: "easeOut" }}
                  >
                    <h3 className="font-display text-2xl font-semibold text-foreground">
                      {mode === "signin" ? "Welcome Back" : mode === "signup" ? "Create Your Account" : "Reset Password"}
                    </h3>
                    <p className="mt-1.5 text-sm text-muted-foreground">
                      {mode === "signin"
                        ? "Sign in to continue your trading journey."
                        : mode === "signup"
                          ? "One account — terminal, prop challenges, journal and rewards."
                          : "Enter your email and we will send a reset link."}
                    </p>
                    {resetSent && (
                      <p className="mt-4 rounded-xl border border-primary/30 bg-primary/10 px-4 py-3 text-sm text-primary">
                        Reset email sent — check your inbox.
                      </p>
                    )}
                    <form
                      className="mt-6 space-y-4"
                      onSubmit={(e) => { e.preventDefault(); void handleSubmit(e); }}
                    >
                      <div className="space-y-1.5">
                        <Label htmlFor="auth-email">Email</Label>
                        <div className="relative">
                          <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                          <Input
                            id="auth-email"
                            type="email"
                            required
                            autoComplete="email"
                            placeholder="trader@example.com"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            className="pl-9"
                          />
                        </div>
                      </div>
                      {mode !== "forgot" && (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between">
                            <Label htmlFor="auth-password">Password</Label>
                            <button
                              type="button"
                              onClick={() => { setMode("forgot"); setResetSent(false); }}
                              className="text-xs text-muted-foreground transition-colors hover:text-foreground"
                            >
                              Forgot password?
                            </button>
                          </div>
                          <div className="relative">
                            <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                            <Input
                              id="auth-password"
                              type={showPassword ? "text" : "password"}
                              required
                              autoComplete={mode === "signin" ? "current-password" : "new-password"}
                              placeholder="••••••••"
                              value={password}
                              onChange={(e) => setPassword(e.target.value)}
                              className="pl-9 pr-10"
                            />
                            <button
                              type="button"
                              onClick={() => setShowPassword((v) => !v)}
                              aria-label={showPassword ? "Hide password" : "Show password"}
                              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground transition-colors hover:text-foreground"
                            >
                              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                            </button>
                          </div>
                        </div>
                      )}
                      {mode === "signup" && (
                        <div className="space-y-1.5">
                          <Label htmlFor="auth-promo">Partner / Promo Code <span className="text-muted-foreground">(optional)</span></Label>
                          <div className="relative">
                            <Ticket className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                            <Input
                              id="auth-promo"
                              type="text"
                              placeholder="Enter code"
                              value={promoCode}
                              onChange={(e) => setPromoCode(e.target.value)}
                              className="pl-9"
                            />
                          </div>
                          {promoState.kind === "valid" && promoState.name && (
                            <p className="text-xs text-primary">Code applied — {promoState.name}</p>
                          )}
                          {promoState.kind === "invalid" && (
                            <p className="text-xs text-destructive">{promoState.msg || "Invalid code"}</p>
                          )}
                        </div>
                      )}
                      <Button type="submit" disabled={loading} className="w-full gap-2">
                        {loading && <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />}
                        {mode === "signin" ? "Sign in" : mode === "signup" ? "Create account" : "Send Reset Link"}
                        <ArrowRight className="h-4 w-4" />
                      </Button>
                    </form>
                    <div className="my-5 flex items-center gap-3 text-xs text-muted-foreground">
                      <span className="h-px flex-1 bg-border" />or<span className="h-px flex-1 bg-border" />
                    </div>
                    <Button type="button" variant="outline" disabled={googleLoading} onClick={handleGoogleSignIn} className="w-full gap-2.5">
                      {googleLoading ? (
                        <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
                      ) : (
                        <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden>
                          <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.76h3.57c2.08-1.92 3.27-4.74 3.27-8.09z" />
                          <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.76c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23z" />
                          <path fill="#FBBC05" d="M5.84 14.11a6.6 6.6 0 0 1 0-4.22V7.05H2.18a11 11 0 0 0 0 9.9l3.66-2.84z" />
                          <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.05l3.66 2.84c.87-2.6 3.3-4.51 6.16-4.51z" />
                        </svg>
                      )}
                      Continue with Google
                    </Button>
                    <div className="mt-6 text-center text-sm">
                      <span className="text-muted-foreground">
                        {mode === "signin" ? "New to InspireTrade? " : "Already have an account? "}
                      </span>
                      <button
                        type="button"
                        onClick={() => { setMode(mode === "signin" ? "signup" : "signin"); setResetSent(false); }}
                        className="font-medium text-[#dbe2ea] transition-colors hover:underline focus:outline-none"
                      >
                        {mode === "signin" ? "Create an account" : "Sign in"}
                      </button>
                    </div>
                    <p className="mt-5 text-center text-[11px] text-muted-foreground/70">
                      By continuing you agree to the InspireTrade terms of service and privacy policy.
                    </p>
                  </motion.div>
                </AnimatePresence>
              </div>
            </div>
          </div>
        </AuthTiltCard>
      </motion.div>
    </motion.div>
  );

'''
s = s.replace(ov_anchor, node + ov_anchor, 1)

open(P, "w").write(s)
print("panel rebuilt")
