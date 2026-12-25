#!/usr/bin/env python3
"""P201 part 2 — PremiumPage: every date row always renders; missing values
show an honest unavailable state. + whopDateUnavailable key ×4 locales."""

import sys, re
ROOT = "/home/z/my-project"

def edit(path, pairs):
    p = f"{ROOT}/{path}"
    s = open(p, encoding="utf-8").read()
    for old, new in pairs:
        n = s.count(old)
        if n != 1:
            print(f"FAIL [{path}] anchor x{n}: {old[:110]!r}")
            sys.exit(1)
        s = s.replace(old, new)
    open(p, "w", encoding="utf-8").write(s)
    print(f"ok {path}")

edit("client/src/pages/PremiumPage.tsx", [(
"""              {premiumSince && (
                <div>
                  <p className="text-xs text-muted-foreground">{t("whopMemberSince")}</p>
                  <p className="text-sm font-semibold font-number">{whopFormatDate(new Date(premiumSince).toISOString(), language)}</p>
                </div>
              )}
              {premiumUntil ? (
                <div>
                  <p className="text-xs text-muted-foreground">{t("whopExpires")}</p>
                  <p className="text-sm font-semibold font-number text-amber-400">{whopFormatExpiry(premiumUntil, language)}</p>
                </div>
              ) : periodEnd ? (
                <div>
                  <p className="text-xs text-muted-foreground">{t("whopRenews")}</p>
                  <p className="text-sm font-semibold font-number">{whopFormatExpiry(periodEnd, language)}</p>
                </div>
              ) : null}
              {subscribedAt ? (
                <div>
                  <p className="text-xs text-muted-foreground">{t("whopPurchased")}</p>
                  <p className="text-sm font-semibold font-number">{whopFormatDate(new Date(subscribedAt).toISOString(), language)}</p>
                </div>
              ) : null}
              {msLeft != null && (
                <div>
                  <p className="text-xs text-muted-foreground">{t("whopRemaining")}</p>
                  <p className={cn("text-sm font-semibold font-number", msLeft <= 0 ? "text-destructive" : "text-success")}>
                    {msLeft <= 0 ? t("whopExpired") : whopRemainingText(msLeft, language)}
                  </p>
                </div>
              )}""",
"""              {/* P201 — every date row ALWAYS renders while premium: a
                  missing backend value shows an honest unavailable state
                  instead of silently hiding the section. Dates are never
                  invented — the backend's nulls become "not available". */}
              <div>
                <p className="text-xs text-muted-foreground">{t("whopMemberSince")}</p>
                <p className="text-sm font-semibold font-number">
                  {premiumSince ? whopFormatDate(new Date(premiumSince).toISOString(), language) : <span className="text-muted-foreground">{t("whopDateUnavailable")}</span>}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">{premiumUntil ? t("whopExpires") : t("whopRenews")}</p>
                {premiumUntil || periodEnd ? (
                  <p className={cn("text-sm font-semibold font-number", premiumUntil && "text-amber-400")}>
                    {whopFormatExpiry(premiumUntil ?? periodEnd, language)}
                  </p>
                ) : (
                  <p className="text-sm font-semibold text-muted-foreground">{t("whopDateUnavailable")}</p>
                )}
              </div>
              <div>
                <p className="text-xs text-muted-foreground">{t("whopPurchased")}</p>
                <p className="text-sm font-semibold font-number">
                  {subscribedAt ? whopFormatDate(new Date(subscribedAt).toISOString(), language) : <span className="text-muted-foreground">{t("whopDateUnavailable")}</span>}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">{t("whopRemaining")}</p>
                {msLeft != null ? (
                  <p className={cn("text-sm font-semibold font-number", msLeft <= 0 ? "text-destructive" : "text-success")}>
                    {msLeft <= 0 ? t("whopExpired") : whopRemainingText(msLeft, language)}
                  </p>
                ) : (
                  <p className="text-sm font-semibold text-muted-foreground">{t("whopDateUnavailable")}</p>
                )}
              </div>""")])

# ---------- i18n key ×4 ----------
p = f"{ROOT}/client/src/lib/language-context.tsx"
s = open(p, encoding="utf-8").read()
blocks = [m.start() for m in re.finditer(r'whopMemberSince:', s)]
assert len(blocks) == 4, f"whopMemberSince x{len(blocks)}"
translations = {
    'en': 'whopDateUnavailable: "Not available",',
    'ru': 'whopDateUnavailable: "Недоступно",',
    'uz': 'whopDateUnavailable: "Ma’lum emas",',
    'ar': 'whopDateUnavailable: "غير متوفر",',
}
order = ["en", "ru", "uz", "ar"]
for pos, lang in zip(reversed(blocks), reversed(order)):
    line_end = s.find("\n", pos)
    s = s[:line_end + 1] + f"    {translations[lang]}\n" + s[line_end + 1:]
open(p, "w", encoding="utf-8").write(s)
print("ok language-context (+4 keys)")

print("P201 part 2 done")
