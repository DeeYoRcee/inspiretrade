# PHASE 92 — yakuniy hisobot (2026-12-01)

## 1) 0% target ildizi
- profit target uchun 2-Step PHASE tizimi umuman mavjud emas edi (hamma hisobda yagona stored target); Instant hisoblar 100% pseudo-target bilan misleading progressbar ko'rsatardi; PASSED hisoblar evaluation'da `active`ga DEMOTE qilinar edi (demote bug, tuzatildi); har UI sirt o'zi hisoblab, mos kelmagan.
- Yechim: yagona server-authoritative `targetInfoFor()` (shared/prop-target.ts) — barcha payload va UI shu yerdan o'qiydi; client endi hech qanday target hisoblamaydi.

## 2) Target qoidalari (hisob turi bo'yicha)
- 1-Step: stored purchased target (standard 10%), progress = profit/target.
- 2-Step: PHASE 1 = purchased (10%) → PHASE 2 = ×0.5 (5%), transition eval'da avtomatik (event phase2_entered + admin alert); phase-2 foyda phaseStartBalance'dan hisoblanadi; target SUMMA doim ORIGINAL balansdan ($10k → P2: +$500 → $10,500).
- Instant: N/A — "No challenge target".
- Custom: aynan sotib olingan stored target (hech qachon global bilan almashtirilmaydi).
- Funded: eski challenge target ko'rsatilmaydi (funded info + payout panel).
- Formula: targetUsd = originalBalance × pct/100; drawdownlar doim original balansga bog'liq (kuchsizlantirilmagan).

## 3) O'zgargan fayllar
shared/prop-target.ts (yangi), trading-engine.ts (targetBaseBalance + demote fix), trading/store.ts (phase transition, AccountDoc.phase/phaseStartBalance, payload targetInfo), client: PropFirmPage (tile + switcher guruhlash), TradingBlotter (RuleStateBar), trading-api (types), theme-context (storm), PriceChart (WeatherOverlay canvas), FramesSection/FramesGallery/CertificatePage/CaseFactory(AdminPage)/TraderIdentity(new)/Leaderboard/LeaderboardPanel/FramePickerDialog(new)/ProfilePage/Navbar/App(GlobalChat, ProfilePresentation, use-premium fix), api/_src/admin/withdrawals.ts (processing claim), tests/phase92-target.test.ts (14).

## 4) Mavjud hisoblar
Qoidalar saqlanadi: eski 2-Step hisoblarga phase="phase1" semantikasi (target 10% o'zgarmagan); passed/funded, payout, burn/keep, wallet, pricing o'zgarmagan (testlar bilan tasdiqlandi).

## 5) Testlar
682/682 (24 P91 + 14 P92 yangi) · tsc 0 · client+api build ✓.

## 6) Commit/deploy
Merge commit push qilindi (b63ee33 P92 → merge orqali main). Deploy avtomatik pipeline — pushdan keyin yangi bundle 1-2 daqiqada jonlanadi; tekshirish: curl inspiretrade.site bundle marker "pfNoTargetInstant".

## 10 ta UX fix (barchasi bajarildi)
1 frames caption ✓ 2 CEO frame faqat super_admin ✓ 3 certificate shrift ✓ 4 Case Factory 27 fragment ✓ 5 withdrawals paid/reject ✓ 6 VIP frame + edit-dialog frames + /frames ✓ 7 leaderboards avatar+profil ✓ 8 rain/snow realistik + storm ✓ 9 nickname crash ✓ 10 challenges guruhlash ✓
