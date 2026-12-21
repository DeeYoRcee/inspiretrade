/* P204 audit report — body content (Uzbek). */
module.exports.build = ({ h1, h2, body, tableTitle, dataTable }) => {
  const out = [];

  // ---- 1. Boshqaruv xulosasi ----
  out.push(h1("1. Boshqaruv xulosasi"));
  out.push(body([{ t: "Bu hisobot ikki mustaqil tekshiruvni birlashtiradi: (A) Owner tomonidan qo'lda beriladigan VIP sovg'alari sanalari va oylik/yillik davriylik mantiqi, (B) savdo terminalidagi TP/SL (Take Profit / Stop Loss) va qo'lda pozitsiyani yopish funksiyalarining ishlamasligi. Tekshiruv faqat kod va testlar ustida olib borildi: real foydalanuvchi obunalari, balanslar va pozitsiyalari birortasi ham o'zgartirilmadi." }]));
  out.push(body([{ t: "A qismning asosiy xulosasi: " }, { t: "Owner gift sanalari to'g'ri saqlanadi va API orqali to'liq qaytariladi", b: true }, { t: " — 'premiumSince' haqiqiy grant sanasi, 'premiumUntil' aynan 30 yoki 365 kunlik muddat. Bitta ko'rinmas nuqson topildi: gift yo'li 'subscribedAt' maydonini yozmaydi, shu sababli Premium sahifadagi \"Purchased\" qatori sovg'a oluvchida \"Mavjud emas\" ko'rinadi. Oylik VIP hamma yo'llarda aynan 30 kun, yillik aynan 365 kun — kalendarka oy/yil hisobi emas, bu kodda hujjatlashtirilgan qoida." }]));
  out.push(body([{ t: "B qismning asosiy xulosasi: TP/SL o'zgarmasligining va yopish ishlamasligining ikkita aniq sababi topildi va minimal darajada tuzatildi (commit " }, { t: "c2f1408", b: true }, { t: ", production'ga deploy qilindi): birinchisi, serverda SL/TP tahriri qat'iy quote-gate ortida turgan — narx manbasi muammoli bo'lgan har bir daqiqada 503 NO_QUOTE bilan rad etilgan; ikkinchisi, klientda close/cancel/order so'rovlaridagi xatolar jimlikda yutib yuborilgan — foydalanuvchi tugma \"o'lik\" deb his qilgan. Muhim: SL/TP trigger yo'nalishlari (BUY/SELL) va risk-qoidalari auditta to'g'ri chiqdi, hech biri o'zgartirilmadi." }]));
  out.push(body([{ t: "Tavsiyalar: (1) grant-vip'ga 'subscribedAt' yozilishi — bitta qator; (2) Owner qayta gift'ida mavjud muddatdan uzoq 'premiumUntil' qisqarmasligi uchun max() kengaytirish; (3) provider outage davrida SL/TP triggerlari hozircha ovozli ogohlantirish bilan chop etiladi — bu PHASE 64 xavfsizlik qarori bo'lib, uni o'zgartirish alohida qaror talab qiladi." }], { after: 200 }));

  // ---- 2. Qamrov va uslub ----
  out.push(h1("2. Tekshiruv qamrovi, manbalar va uslub"));
  out.push(body([{ t: "Tekshiruv obyektlari: " }, { t: "api/_src/admin/grant-vip.ts", b: true }, { t: " (Owner gift), " }, { t: "api/_src/whop/balance-buy.ts", b: true }, { t: " (balansdan VIP xaridi), " }, { t: "api/_src/whop/verify.ts", b: true }, { t: " va " }, { t: "api/_src/whop/webhook.ts", b: true }, { t: " (Whop obunasi), " }, { t: "api/_src/wallet/rampex-core.ts", b: true }, { t: " (to'lov yadrolari umumiy yordamchilari), " }, { t: "client/src/pages/PremiumPage.tsx", b: true }, { t: " (UI), " }, { t: "api/_src/trading/store.ts", b: true }, { t: ", " }, { t: "shared/trading-engine.ts", b: true }, { t: " va terminal klient komponentlari (TradingBlotter, TradingPanel, PriceChart)." }]));
  out.push(body([{ t: "Usul: har bir faollashtirish yo'lining yozadigan bazaviy maydonlari to'liq o'qildi; davriylik hisobi manba kodidan qat'iy ko'rsatildi; chegara holatlari (31-yanvar, 29-fevral) Python bilan deterministik hisoblandi (UTC epoch ms ustida); TP/SL trigger yo'nalishlari nod.js testlarida aniq narxlar bilan tekshirildi. Hisobotda \"tekshirilgan\" deb atalgan har bir fakt kodi ochib ko'rilgan qatorlarga, \"hisoblangan\" faktlar esa dastur natijasiga asoslanadi; taxminlar alohida belgilangan." }]));
  out.push(body([{ t: "Qamrov chegarasi: production bazasidagi hech qanday yozuv o'qilmadi (faqat kod); Whop API kaliti qiymati, foydalanuvchi ma'lumotlari va real narxlar tekshiruvga kirmagan. Davriylik hisobi kod qoidasiga ko'ra epoch millisekundlarda bajariladi." }], { after: 200 }));

  // ---- 3. Owner gift ----
  out.push(h1("3. Owner-gift VIP sanalari (1-topshiriq)"));
  out.push(h2("3.1. Gift oqimi zanjiri"));
  out.push(body([{ t: "Owner Panel → POST /api/admin?action=grant-vip → " }, { t: "grant-vip.ts handler", b: true }, { t: " (requireAdmin bilan faqat egaga ochiq). Handler 'uid' yoki 'username' orqali foydalanuvchini topadi va " }, { t: "users/{uid}/profile", b: true }, { t: " yo'liga atomic update yozadi: isPremium, premiumPlan (tier), vip, premiumSince, premiumSource=\"owner\", premiumInterval, usernameCap va premiumUntil. Qayta gift bir xil yo'l bilan boradi; revokada (vip=false) barcha flaglar tozalanadi va VIP ramkasi (frame) o'chiriladi. Shuningdek birinchi marta premium olgan foydalanuvchiga idempotent +500 XP beriladi." }]));
  out.push(h2("3.2. Yoziladigan sanalar — yo'llar bo'yicha taqqoslash"));
  out.push(tableTitle("Jadval 1: har bir faollashtirish yo'li yozadigan sanaviy maydonlar (tekshirilgan — manba kodi)"));
  out.push(dataTable(
    ["Maydon", "Owner gift", "Balans xaridi", "Whop xaridi"],
    [
      ["premiumSince", "Ha — grant vaqti (Date.now)", "Ha — birinchi xarid sanasi saqlanadi", "Ha — hech qachon qaytarilmaydi (regress yo'q)"],
      ["premiumUntil", "Ha — grant+30/365 kun yoki null", "Ha — existingEnd yoki now + 30/365 kun", "Yo'q (Whop'da currentPeriodEnd ishlatiladi)"],
      ["subscribedAt", "Yo'q (yozilmaydi)", "Ha — whopMemberships mirror", "Ha — Whop subscribed_at (ISO, ms'ga normallashtiriladi)"],
      ["currentPeriodEnd", "Yo'q (yozilmaydi)", "Yo'q — lekin verify premiumUntil'dan to'ldiradi", "Ha — renewal_period_end (ISO/epoch-ms normalizatsiya)"],
    ],
    [16, 28, 28, 28]));
  out.push(body([{ t: "Xulosa 1: gift sanalari to'g'ri saqlanadi — premiumSince aynan Owner grant qilgan daqiqadir (foydalanuvchi Premium sahifasini ochgan vaqti emas), premiumUntil aynan berilgan davriylik. " }, { t: "Xulosa 2 (F1 nuqson):", b: true }, { t: " grant yo'li 'subscribedAt' va 'currentPeriodEnd'ni yozmaydi. Verify endpoint buni cheklovli kompensatsiya qiladi: premiumUntil bilan premiumSince javobda qaytadi, lekin subscribedAt null bo'ladi." }]));
  out.push(h2("3.3. API javobi va Premium sahifada ko'rinishi"));
  out.push(body([{ t: "P201'dan beri /api/whop?action=verify barcha to'rt tarmoqda (balance-authoritative, whop topilgan, whop topilmagan, API sozlanmagan) to'liq sanaviy to'plamni qaytaradi — yetishmayotgan qiymat null sifatida. Owner-gift foydalanuvchi uchun javobda: premiumSince ✓, premiumUntil ✓, subscribedAt = null, currentPeriodEnd = null. Premium sahifa (P203 tahriridan keyin) uch qatorni ko'rsatadi:" }]));
  out.push(tableTitle("Jadval 2: gift oluvchining Premium sahifasi (tekshirilgan)"));
  out.push(dataTable(
    ["UI qatori", "Manba maydoni", "Gift oluvchida ko'rinishi"],
    [
      ["Purchased", "subscribedAt (verify)", "Ha — lekin gift'da yo'q: \"Mavjud emas\" (F1)"],
      ["VIP ends", "premiumUntil", "Ha — aniq sana+vaqt (amber)"],
      ["Time remaining", "currentPeriodEnd ?? premiumUntil", "Ha — 30 sekundlik jonli taymer"],
    ],
    [24, 38, 38]));
  out.push(body([{ t: "Demak, gifted foydalanuvchi VIP tugashini va qolgan vaqtni to'liq ko'radi; faqat \"Purchased\" qatori bo'sh holatda turadi. Bu yolg'on ma'lumot emas — UI halol \"Mavjud emas\" holatini ko'rsatadi (P201 kontrakti: null hech qachon o'ylab topilmaydi)." }]));
  out.push(h2("3.4. Faollashtirish yo'llari farqlari va topilmalar"));
  out.push(body([{ t: "F2 (eng muhim inkonsistentlik):", b: true }, { t: " grant-vip premiumUntil'ni 'Date.now() + kun' sifatida YOZADI va mavjud qiymat bilan solishtirmaydi. Agar foydalanuvchida uzunroq muddatli faol VIP bo'lsa (masalan, balansdan 1 yillik premium 6 oy qolgan bo'lsa), Owner bir oylik gift berishi UNI QISQARTIRADI. Balans yo'lida aksincha extendPremiumUntil max(current, now) qoidasi bor — qisqarish mumkin emas." }]));
  out.push(body([{ t: "F3 (kichik): qayta gift premiumSince'ni yangi sana bilan almashtiradi — foydalanuvchining haqiqiy birinchi premium sanasi yo'qoladi. Balans/Whop yo'llarida esa premiumSince hech qachon qaytarilmaydi. F4 (ma'lumot): Whop webhook foydalanuvchi Whop obunasini yo'qotganda premiumSource=\"whop\" bo'lganlarni avtomat revoka qiladi; \"owner\" source bunga kirmaydi — gift faqat premiumUntil reaktiv nafaqaligi orqali tugaydi." }], { after: 200 }));

  // ---- 4. Davrlar ----
  out.push(h1("4. Monthly va Yearly davriylik auditi (2-topshiriq)"));
  out.push(h2("4.1. Aynan amalga oshirilgan davriylik"));
  out.push(body([{ t: "Uchta yo'ldagi konstanta bir xil va bu kodda ochiq hujjatlashtirilgan (P64R4 izohi: \"monthly = 30 days, yearly = 365 days\"). Kalendarka oy/yil hisobi (masalan, Date'ning addMonths kabi) PROYEKTDA UMUMAN ISHLATILMAYDI — bu taxmin emas, to'liq qidiruv natijasi: premiumUntil hisobida faqat 86_400_000 ms ko'paytuvchilari mavjud." }]));
  out.push(tableTitle("Jadval 3: davriylik konstantalari (tekshirilgan)"));
  out.push(dataTable(
    ["Yo'l", "Funktsiya/konstanta", "Monthly", "Yearly"],
    [
      ["Owner gift", "PLAN_DAYS (grant-vip.ts:27)", "30 kun", "365 kun"],
      ["Balans xaridi", "periodMs (balance-buy.ts:59)", "30 kun", "365 kun"],
      ["Rampex to'lovi", "VIP_PLAN_DAYS (rampex-core.ts:411)", "30 kun", "365 kun"],
      ["Whop xaridi", "Whop obuna periodlari (tashqi)", "Whop taqvimi", "Whop taqvimi"],
    ],
    [22, 34, 22, 22]));
  out.push(h2("4.2. Chegara holatlari — deterministik hisob"));
  out.push(body([{ t: "Hisob epoch-ms + timedelta orqali bajarildi (ilova kodi bilan bir xil matematika). Natijalar:" }]));
  out.push(tableTitle("Jadval 4: chegara sanalari (hisoblangan)"));
  out.push(dataTable(
    ["Boshlanish (UTC)", "Davriylik", "Tugash (UTC)", "Izoh"],
    [
      ["2026-01-31 12:00", "Monthly (+30k)", "2026-03-02 12:00", "Kalendarka oy emas: fevral 28 kun"],
      ["2028-02-29 12:00", "Monthly (+30k)", "2028-03-30 12:00", "Kabisa yili muammosi yo'q"],
      ["2026-01-31 12:00", "Yearly (+365k)", "2027-01-31 12:00", "Sana o'z-o'zidan to'g'ri tushadi"],
      ["2028-02-29 12:00", "Yearly (+365k)", "2029-02-28 12:00", "Kabisa 366-kun hisobga kirmaydi"],
      ["2028-01-01 12:00", "Yearly (+365k)", "2028-12-31 12:00", "Kabisa yili ichida 1 kun farq"],
    ],
    [24, 20, 24, 32]));
  out.push(body([{ t: "Timezone: saqlash UTC epoch-ms; UI formatlash foydalanuvchi tiliga mos (whopFormatExpiry). Server va klient turli timezone'larda bo'lsa ham epoch-ms taqsimotida xato yuzaga kelmaydi — tekshirilgan." }]));
  out.push(h2("4.3. Whop yangilanishi va davr mantiqining bir xilligi"));
  out.push(body([{ t: "Balans yangilanishi (renewal): extendFrom = mavjud premiumUntil hali kelajakdami ? u sana : now; newEnd = extendFrom + period. Demak yangilanish MAVJUD TUGASH SANASIDAN davom etadi, hozirgi vaqtdan qayta boshlamaydi — xaridorga zarar yo'q (tekshirilgan, balance-buy.ts:128-131). Rampex'dagi extendPremiumUntil ham xuddi shu max(current, now) + period formulasini ishlatadi." }]));
  out.push(body([{ t: "Whop tomoni: webhook Whop'ning real renewal_period_end maydonini whopMemberships yozuviga yozadi va verify currentPeriodEnd sifatida qaytaradi (P201 normalizatsiyasi bilan — ISO yoki epoch-seconds kelasadi va ms'ga aylantiradi). Whob xaridi profilda premiumUntil yozmaydi — shu sababli Whop'ning yangilanish davri profile muddatini qisqartira olmaydi; profildagi premiumUntil (balans/gift) kelajakda bo'lsa, P191R4 qoidasi bilan u AUTHORITATIVE bo'lib, eski Whop ma'lumoti ustidan g'alaba qozonadi." }]));
  out.push(h2("4.4. Qo'shimcha kun yoki qisqarish xavflari"));
  out.push(body([{ t: "1) Xavfsiz: balans xaridi/kengaytmasi va Rampex — max() bazasi, qisqarish yo'q; takroriy xarid idempotency (purchaseKey, 409) bilan himoyalangan. 2) XAVF (yana F2): Owner gift mavjud muddatni qisqartirishi va premiumSource'ni \"owner\"ga almashtirishi mumkin. 3) XAVF emas, lekin e'tibor: \"yearly = 365 kun\" degan qoidada kabisa yilida foydalanuvchi kalendarka yildan 1 kun kam oladi (2028-01-01 → 2028-12-31); bu qaror yozilgan (konstantalar) — o'zgartirish talab qilinsa, hisoblash bir joyda (konstantalar jadvali) amalga oshiriladi." }], { after: 200 }));

  // ---- 5. Terminal ----
  out.push(h1("5. Terminal TP/SL va qo'lda yopish tashxisi (3-topshiriq, P204)"));
  out.push(h2("5.1. TP/SL o'rnatish/tahrirlash ishlamasligining asl sababi"));
  out.push(body([{ t: "asl sabab serverda:", b: true }, { t: " modifyPosition va modifyOrder (api/_src/trading/store.ts) SL/TP tahririni P179 qat'iy quote-gate'iga bog'lab qo'ygan edi. Bu gate quote ikki holatda yo'q qiladi: manba bayroqlangan 'stale' (TrueFX o'chib Yahoo'ning 15 daqiqalik kechikkan narxiga tushganda) yoki umumiy feed falayisi (quotesForState .catch(() => ({})) bo'sh map qaytaradi). Har ikkala holatda tahrir 503 NO_QUOTE bilan rad etilib, SL/TP YOZILMAS EDI — \"TP/SL ishlamayapti\"ning aynan o'zi. Tahrir hech narsani bajaruvchi operatsiya emas (faqat daraja saqlaydi), shuning uchun P204'da ikkisi ham P203'dagi yumshoq gate'ga (requireQuoteForClose) o'tkazildi: oxirgi ma'lum narx ustida validatsiya saqlanadi, tahrir esa har qanday holatda joyiga tushadi. Order OCHISH (entry) qat'iy gate'da qoldi — u haqiqiy bajaruv narxni talab qiladi." }]));
  out.push(body([{ t: "Trigger mantiqi (SL/TP ni bajaruvchi evaluateAccount) tekshirildi va TO'G'RI chiqdi: BUY bid ≤ sl yoki bid ≥ tp; SELL ask ≥ sl yoki ask ≤ tp (checkExitTrigger, shared/trading-engine.ts:267-275). Yo'nalish xatosi yo'q. Provider outage davrida esa triggerlar ataylab o'tkazib yuboriladi (PHASE 64 §9: buzoq narxga SL/TP soxta bajarilishining oldini olish) — bu qaror P204'da o'zgartirilmadi (risk-qoida)." }]));
  out.push(h2("5.2. Qo'lda yopish ishlamasligining asl sababi"));
  out.push(body([{ t: "Ikki qatlam: (1) Server — xuddi shu qat'iy gate 503 NO_QUOTE bilan yopishni bloklaydi; bu P203'da (requireQuoteForClose) allaqachon yumshatilgan edi — stale feed'da ham pozitsiya oxirgi ma'lum mid'ga yopiladi. (2) Klient — use-trading.ts'dagi run() o'rami har qanday server xatosini state'ga yutib, null qaytarardi: Blotter'dagi \"Close\" tugmasi success toastsiz hech narsa qilmasdi, xato esa umumiy error o'zgaruvchisida ko'rinmasdi. P204: closePosition/closeAll/cancelOrder/placeOrder runThrow'ga o'tkazildi; Blotter \"Close failed\", \"Partial close failed\", \"Close all failed\", \"Cancel failed\" toastlari bilan server haqiqiy sababini ko'rsatadi; ticket \"Order rejected\" toastini chiqaradi. Chart'dagi drag-linlar (MT5-uslubi SL/TP tortish) allaqachon runThrow edi — ularda xato toast'langan (P99.2)." }]));
  out.push(h2("5.3. Ta'sir etgan fayllar va qo'llangan tuzatishlar"));
  out.push(tableTitle("Jadval 5: o'zgarishlar xaritasi (commit c2f1408)"));
  out.push(dataTable(
    ["Fayl", "Funksiya", "O'zgarish"],
    [
      ["api/_src/trading/store.ts", "modifyPosition", "qat'iy gate → requireQuoteForClose (yumshoq)"],
      ["api/_src/trading/store.ts", "modifyOrder", "xuddi shu yumshoq gate"],
      ["client/src/hooks/use-trading.ts", "closePosition/closeAll/cancelOrder/placeOrder", "run → runThrow (rethrow)"],
      ["client/.../TradingBlotter.tsx", "close/closeHalf/closeAll/cancel", "try/catch + xato toastlari"],
      ["client/.../TradingPanel.tsx", "doSubmit", "try/catch + \"Order rejected\" toast"],
    ],
    [30, 34, 36]));
  out.push(body([{ t: "Keng qamrovli o'zgarish QILINMADI: trading engine kadenciyasi, SL/TP trigger shartlari, margin/leverage, stop-out va drawdown qoidalari, daily-fee cron — hammasi o'zgarmagan. Avtomatik evaluator (SL/TP/stop-out bajarilishi) qat'iy gate'da qoldi." }]));
  out.push(h2("5.4. Qolgan cheklovlar"));
  out.push(body([{ t: "Provider outage davri (masalan, TrueFX o'lgan 10 daqiqa)da: SL/TP AVTOMATIK bajarilmaydi (soxta bajarilishdan saqlash qarori) — bu davrda pozitsiya faqat qo'lda yumshoq narxga yopilishi mumkin. Bu savdo oqibatli dizayn qarori; almashtirish variantlari (masalan, \"stale' davri 60 sekunddan oshsa ogohlantirish karnayi\") tavsiyalar bo'limida. Boshqa topilgan xavf yo'q; duplicate-close himoyasi (idempotent XP kalitlari + pozitsiya yo'qolishi → 404) tug'ri ishlaydi." }], { after: 200 }));

  // ---- 6. Testlar ----
  out.push(h1("6. Test natijalari (4-topshiriq)"));
  out.push(tableTitle("Jadval 6: deterministik regression testlar (tests/p204-tpsl-close.test.ts)"));
  out.push(dataTable(
    ["Test", "Ssenariy", "Natija"],
    [
      ["§1", "TP/SL trigger yo'nalishlari BUY/SELL — aniq bid/ask narxlarida 8 holat", "PASS"],
      ["§2", "SL/TP modify validatsiyasi BUY/SELL yo'nalish saniti", "PASS"],
      ["§3", "Yumshoq gate wiring: close/closeAll/modify/modifyOrder", "PASS"],
      ["§4", "UI'da xatolar ovozsiz yutilmasligi (rethrow + toastlar)", "PASS"],
      ["§5", "Risk xavfsizligi: stale-flag ijobiy bajariilmaydi, EXEC_STALE_MS o'zgarmagan", "PASS"],
    ],
    [10, 70, 20]));
  out.push(body([{ t: "To'liq test bazasi: 48 fail — P204'dan oldingi bazaviy ko'rsatkich bilan aynan bir xil (yangi buzilish yo'q; 5 ta yangi P204 testi faqat yangi faylda). TypeScript kompilyatsiyasi 0 xato, production build muvaffaqiyatli. VIP davriylik hisoblari (Jadval 4) Python'da alohida dastur bilan qayta hisoblandi va hisobotdagi qiymatlar bilan solishtirildi." }]));
  out.push(body([{ t: "Deploy: commit c2f1408 origin/main'ga push qilindi va Vercel production'ga tushdi (yangi bundle). Live tekshiruv: /api/trading gate'lari 401 unauth bilan javob beradi (auth sog'lom), sayt ochildi va yangi bundle xizmat qilmoqda. Real pozitsiya, balans yoki obunaga tegilmadi — testlar faqat kod darajasida (node --test) va deterministik narxlar bilan bajarildi." }], { after: 200 }));

  // ---- 7. Xavfsizlik ----
  out.push(h1("7. Xavfsizlik tasdiqlari"));
  out.push(body([{ t: "Auditing butun davomida quyidagilarga tegilmadi: real foydalanuvchi obunalari (o'qilmadi/o'zgartirilmadi), tugash sanalari (reset/kengaytirish/qisqartirish yo'q), VIP narxlari, Whop to'lov oqimi, wallet balanslari, risk engine qoidalari (drawdown, stop-out, leverage, margin), trading engine kadenciyasi. Test ma'lumotlari: faqat in-memory obyektlar va deterministik timestamp'lar. Deploy faqat to'rt kichik fayldagi tuzatish bilan cheklandi." }]));

  // ---- 8. Tavsiyalar ----
  out.push(h1("8. Yakuniy tavsiyalar (minimal tuzatishlar ro'yxati)"));
  out.push(tableTitle("Jadval 7: tavsiya etilgan minimal tuzatishlar"));
  out.push(dataTable(
    ["Prioritet", "Tuzatish", "Joyi", "Effekt"],
    [
      ["P1", "grant-vip'ga subscribedAt: Date.now() yozish (gift'da ham Purchased to'ladi)", "grant-vip.ts", "Gift oluvchi \"Purchased\" sanasini ko'radi"],
      ["P2", "Owner gift'da premiumUntil = max(mavjud, now + kun) — qisqarishni blokla", "grant-vip.ts", "Uzun muddatli VIP tasodifan qisqarmaydi"],
      ["P3", "premiumSince faqat birinchi gift'da yozilsin (qayta gift'da saqlansin)", "grant-vip.ts", "Haqiqiy birinchi sana yo'qolmaydi"],
      ["P4", "Stale-quote davrida SL/TP arm'og'i uchun admin ogohlantirish/alert", "store.ts (evaluator)", "Outage'dagi ovozli pozitsiyalar ko'rinadi"],
    ],
    [12, 44, 20, 24]));
  out.push(body([{ t: "P1-P3 bir fayl ichida bir necha qatorlik tuzatishlar — xavfsiz va engine'ga ta'sir qilmaydi. P4 kuzatuv xususiyati (alert) bo'lib, bajarilish mantig'iga tegmaydi. Ushbu tavsiyalar taqriz qilinguncha AMALGA OSHIRILMADI — audit so'rovi shartini bajarish uchun." }], { after: 200 }));

  // ---- Appendix ----
  out.push(h1("Appendix A. Mas'ul fayllar va funksiyalar"));
  out.push(tableTitle("Jadval 8: manba fayllar xaritasi"));
  out.push(dataTable(
    ["Fayl", "Funksiya/qator", "Rol"],
    [
      ["api/_src/admin/grant-vip.ts", "handler (update bloki)", "Owner gift yozuvlari"],
      ["api/_src/whop/balance-buy.ts", "periodMs, activation bloki", "Balansdan VIP: davriylik + kengaytirish"],
      ["api/_src/whop/verify.ts", "handler (4 tarmoq)", "Sanaviy to'plamni qaytarish + reaktiv nafaqa"],
      ["api/_src/whop/webhook.ts", "membership write bloki", "Whop subscribed_at/renewal_period_end"],
      ["api/_src/wallet/rampex-core.ts", "premiumUntilFor/extendPremiumUntil", "To'lov yadrosi davriylik yordamchilari"],
      ["api/_src/trading/store.ts", "modifyPosition/modifyOrder/close/closeAll", "P204 yumshoq gate o'tkazilgan joylar"],
      ["shared/trading-engine.ts", "checkExitTrigger/validatePositionModify", "SL/TP trigger va validatsiya mantiqi (tekshirildi)"],
      ["client/src/pages/PremiumPage.tsx", "qatorlar (215-425)", "Purchased / VIP ends / Time remaining UI"],
      ["client/src/hooks/use-trading.ts", "run/runThrow o'ramlari", "P204 rethrow tuzatishlari"],
    ],
    [34, 34, 32]));
  out.push(body([{ t: "Hisobot tayyorlandi: 21-dekabr, 2026-yil. Barcha \"tekshirilgan\" faktlar commit c2f1408 holatidagi manba kodiga, \"hisoblangan\" qiymatlar deterministik dastur natijasiga asoslanadi." }]));

  return out;
};
