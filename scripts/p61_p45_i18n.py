#!/usr/bin/env python3
"""P45 i18n: remove lifetime keys, update yearlyDesc, add whop* keys — 4 languages."""
import sys

P = "/home/z/my-project/InspireTrade/client/src/lib/language-context.tsx"
s = open(P).read()

def jv(v: str) -> str:
    return '"' + v.replace('\\', '\\\\').replace('"', '\\"') + '"'

# ---------- EN (multi-line block) ----------
old_en = '''    monthlyPlan: "Monthly",
    yearlyPlan: "Yearly",
    lifetimePlan: "Lifetime",
    perMonth: "/ month",
    perYear: "/ year",
    cancelAnytime: "Cancel anytime",
    yearlyDesc: "Only $2.08 per month — save 48%",
    lifetimeDesc: "Pay once and use it for life",
    mostPopular: "🔥 Most popular",
    lifetimeBadge: "♾️ Lifetime",'''
new_en = '''    monthlyPlan: "Monthly",
    yearlyPlan: "Yearly",
    perMonth: "/ month",
    perYear: "/ year",
    cancelAnytime: "Cancel anytime",
    yearlyDesc: "Only $4.17 per month — save $9.89",
    mostPopular: "🔥 Best value",
    whopSubscribe: "Subscribe",
    whopYearlySave: "Save $9.89 vs monthly",
    whopPending: "Verifying payment…",
    whopPendingDesc: "Your payment is being confirmed automatically — this page updates itself, usually within a minute.",
    whopVerifyNow: "I've paid — check again",
    whopSubTitle: "Your subscription",
    whopStatusActive: "Active",
    whopStatusPastDue: "Payment overdue",
    whopStatusCanceling: "Cancels at period end",
    whopRenews: "Renews",
    whopManage: "Manage on Whop",
    whopCurrentPlan: "Current plan",'''
if old_en not in s:
    print("FAIL EN block"); sys.exit(1)
s = s.replace(old_en, new_en, 1)

# ---------- RU / UZ / AR (single-line blocks) ----------
LANGS = {
 "ru": {
  "lifetimePlan": 'lifetimePlan: "Навсегда", ',
  "lifetimeDesc": 'lifetimeDesc: "Одна оплата — пожизненный доступ", ',
  "lifetimeBadge": 'lifetimeBadge: "♾️ Навсегда", ',
  "yearlyDesc_old": 'yearlyDesc: "Всего $2.08 в месяц — экономия 48%", ',
  "mostPopular_old": 'mostPopular: "🔥 Самый популярный", ',
  "yearlyDesc": "Всего $4.17 в месяц — экономия $9.89",
  "mostPopular": "🔥 Лучшая цена",
  "whopSubscribe": "Оформить", "whopYearlySave": "Экономия $9.89 против ежемесячной",
  "whopPending": "Проверяем оплату…",
  "whopPendingDesc": "Оплата подтверждается автоматически — страница обновится сама, обычно в течение минуты.",
  "whopVerifyNow": "Я оплатил — проверить снова", "whopSubTitle": "Ваша подписка",
  "whopStatusActive": "Активна", "whopStatusPastDue": "Просрочка платежа",
  "whopStatusCanceling": "Отмена в конце периода", "whopRenews": "Продление",
  "whopManage": "Управление на Whop", "whopCurrentPlan": "Текущий план",
 },
 "uz": {
  "lifetimePlan": "lifetimePlan: \"Umrlik\", ",
  "lifetimeDesc": "lifetimeDesc: \"Bir marta to‘lang va umrbod foydalaning\", ",
  "lifetimeBadge": "lifetimeBadge: \"♾️ Umrbod\", ",
  "yearlyDesc_old": "yearlyDesc: \"Oyiga atigi $2.08 — 48% tejash\", ",
  "mostPopular_old": "mostPopular: \"🔥 Eng ommabop\", ",
  "yearlyDesc": "Oyiga atigi $4.17 — $9.89 tejash",
  "mostPopular": "🔥 Eng qulay narx",
  "whopSubscribe": "Obuna bo‘lish", "whopYearlySave": "Oylikka qaraganda $9.89 tejash",
  "whopPending": "To‘lov tekshirilmoqda…",
  "whopPendingDesc": "To‘lovingiz avtomatik tasdiqlanmoqda — sahifa o‘zi yangilanadi, odatda bir daqiqada.",
  "whopVerifyNow": "To‘ladim — yana tekshirish", "whopSubTitle": "Sizning obunangiz",
  "whopStatusActive": "Faol", "whopStatusPastDue": "To‘lov kechikdi",
  "whopStatusCanceling": "Davriy oxirida bekor qilinadi", "whopRenews": "Yangilanadi",
  "whopManage": "Whop'da boshqarish", "whopCurrentPlan": "Joriy reja",
 },
 "ar": {
  "lifetimePlan": "lifetimePlan: \"مدى الحياة\", ",
  "lifetimeDesc": "lifetimeDesc: \"ادفع مرة واحدة واستخدمه مدى الحياة\", ",
  "lifetimeBadge": "lifetimeBadge: \"♾️ مدى الحياة\", ",
  "yearlyDesc_old": "yearlyDesc: \"$2.08 شهرياً فقط — توفير 48%\", ",
  "mostPopular_old": "mostPopular: \"🔥 الأكثر شعبية\", ",
  "yearlyDesc": "$4.17 شهرياً فقط — وفّر $9.89",
  "mostPopular": "🔥 الأفضل قيمة",
  "whopSubscribe": "اشترك", "whopYearlySave": "توفير $9.89 مقابل الشهري",
  "whopPending": "جارٍ التحقق من الدفع…",
  "whopPendingDesc": "يتم تأكيد الدفع تلقائيًا — تُحدّث هذه الصفحة نفسها، عادةً خلال دقيقة.",
  "whopVerifyNow": "لقد دفعت — تحقق مرة أخرى", "whopSubTitle": "اشتراكك",
  "whopStatusActive": "نشط", "whopStatusPastDue": "تأخر الدفع",
  "whopStatusCanceling": "الإلغاء في نهاية الفترة", "whopRenews": "التجديد",
  "whopManage": "إدارة على Whop", "whopCurrentPlan": "الخطة الحالية",
 },
}

for lang, tk in LANGS.items():
    for k in ["lifetimePlan", "lifetimeDesc", "lifetimeBadge"]:
        if tk[k] in s:
            s = s.replace(tk[k], "", 1)
        else:
            print(f"FAIL {lang} {k}"); sys.exit(1)
    if tk["yearlyDesc_old"] in s:
        s = s.replace(tk["yearlyDesc_old"], f"yearlyDesc: {jv(tk['yearlyDesc'])}, ", 1)
    else:
        print(f"FAIL {lang} yearlyDesc_old"); sys.exit(1)
    if tk["mostPopular_old"] in s:
        anchor = f"mostPopular: {jv(tk['mostPopular'])}, "
        s = s.replace(tk["mostPopular_old"], anchor, 1)
    else:
        print(f"FAIL {lang} mostPopular_old"); sys.exit(1)
    add = ", ".join(
        f"{k}: {jv(tk[k])}" for k in [
            "whopSubscribe", "whopYearlySave", "whopPending", "whopPendingDesc",
            "whopVerifyNow", "whopSubTitle", "whopStatusActive", "whopStatusPastDue",
            "whopStatusCanceling", "whopRenews", "whopManage", "whopCurrentPlan",
        ]
    ) + ", "
    s = s.replace(anchor, anchor + add, 1)

open(P, "w").write(s)
assert "lifetimePlan" not in s and "lifetimeDesc" not in s and "lifetimeBadge" not in s, "lifetime tokens remain"
for key in ["whopPendingDesc", "whopVerifyNow", "whopManage", "whopYearlySave"]:
    n = s.count(key + ":")
    assert n == 4, (key, n)
print("OK language-context: lifetime removed ×4, whop keys ×4")
