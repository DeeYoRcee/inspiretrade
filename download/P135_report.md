# PHASE 135 — COMPLETION REPORT

**Date**: 2026-12-09 · **Commit**: `6a1079c` (pushed `91d73dc..6a1079c` to main) · **Vercel Production: deployed & live-verified** · TypeScript **0 errors** · p134 suite **12/12** · full suite **1047/1049** (both failures are the pre-existing P118 §2c state — the four car JPEGs physically exist in the tree since commit `c913588`, untouched here; the other, P118 §2a, I updated for the new image-preset precedence).

---

## 1) Firebase Realtime Database rules — verified, but NOT deployed (no credentials here)

**Verification (done, in full):**
- `database.rules.json` is valid JSON (37 top-level blocks).
- The P134 diff is **exactly 8 inserted lines** — the `depositReceipts` + `depositReceiptsIndex` `.read/.write: false` deny blocks — **zero deletions, zero other changes**. Every other block (including `depositRequests` read-own/write-never, `supportInbox`, `notifications`, `users`, `withdrawals`) is byte-identical, so this change **cannot break any existing feature**: those two paths did not exist before P134, client code never touches them (all reads/writes go through the admin-SDK endpoints), and explicit deny only hardens what was implicitly denied.
- **Deployment: NOT performed.** I ran the deploy path honestly: `firebase` CLI is present via npx (firebase-tools 15.38.1), `.firebaserc` points to `inspiretradez-7f020`, but authentication fails — `Failed to authenticate, have you run firebase login?` (no `FIREBASE_TOKEN`, no service-account JSON anywhere in the repo, env has only `DATABASE_URL`). Interactive `firebase login` is impossible in this headless sandbox, so **no deploy was attempted with fake auth and no success is claimed** — Firebase never confirmed anything because it was never called.

**How to deploy (2 minutes):** run on any machine with Firebase access:
```
bash scripts/deploy-rules.sh
```
The script pre-flights the deny blocks locally, deploys **ONLY** database rules (`npx firebase-tools deploy --only database` — hosting/functions/storage/firestore untouched), then pulls `database:rules:get` and diffs it against `database.rules.json` so you get a VERIFIED/WARNING line from Firebase itself.

## 2) Rename — "P2P / Bank Card Transfer" → **"P2P Credit Card Transfer"**

Renamed everywhere: server label (`P2P_METHOD_LABEL`), all translation blocks (EN/RU/UZ — AR intentionally falls back to EN), the Owner Panel card-config heading, comments, and the test pins. Live-verified in the production bundle.

## 3) Prop accounts purchasable via P2P Credit Card Transfer

- **PropPurchaseDialog** now offers three methods: **Wallet balance · 402pay card · P2P**. Choosing P2P opens the deposit dialog in **prop mode**: same Visa/Uzcard owner-configured cards, the **fixed server-computed price** (not editable), receipt screenshot upload, optional note, **"I HAVE PAID — SUBMIT PURCHASE"**.
- **Server** (`POST /api/wallet?action=p2p-prop`): the challenge spec is validated + priced **server-side** (`resolveChallenge` + `computePropPriceUsd` — the exact same functions the wallet and 402pay rails use; client price never trusted), receipt ownership enforced, duplicate submissions blocked by the same `orderKeyGuard`. A **PENDING** request (`depositRequests/{uid}/{id}` with `kind:"prop"` + full challenge snapshot) plus a pending order row are created; the **existing support thread** receives the request (reference, label, price, receipt). **Nothing is created or credited on submission.**
- **Owner approval** (Owner Panel → Deposit Requests, same rows — they show a "Prop purchase (label)" badge; same atomic status-claim): creates the challenge account via `createAccount` with **exactly the same settlement semantics as the 402pay webhook** — purchase XP (`propXpForSize`, idempotent), **partner commission at the new `p2p` source**, `transactionRef: prop:<accountId>`, order row → paid, notification + support-chat message. **The coin balance is never touched for a prop purchase.** Rejection requires a reason, creates nothing, notifies via chat + notification center.

## 4–8) Wallpapers — 3 of 5 shipped; GT3 RS & Force did NOT arrive

**Honest note:** all three image attachments came in under the same filename (`RB22 wallpaper.jfif`) and only **one image file** exists in `upload/` (735×490 JPEG). The two videos arrived fine. So I shipped **exactly what was delivered** and **invented nothing**: **GT3 RS** and **Force** are pending their files — re-upload them (any distinct filenames) and I'll add their catalog entries + CSS in minutes.

| Asset | Source | Processing | Where it now lives |
|---|---|---|---|
| **Fallen Knight** (video 1, 8s storm-garden knight) | `…faa_720w.mp4` | audio **stripped (silent)**, 2× lanczos upscale 736×414→**1472×828**, denoise + **unsharp clarity pass**, CRF 18 | `/videos/fallen-knight.mp4` (5.5 MB) |
| **Warrior** (video 2, 9.9s frozen lich-king) | `…866a_720w.mp4` | same pipeline | `/videos/warrior.mp4` (5.1 MB) |
| **RB22** (Red Bull RB22 F1 image) | `RB22 wallpaper.jfif` | 2× lanczos + unsharp, JPEG q88 | `/backgrounds/rb22.jpg` (92 KB) |

All three are wired into **all three surfaces**:
- **Profile background** — appended to `PROFILE_BACKGROUNDS` (picker → Settings → profile → Background).
- **Terminal background** — chart-background pickers in both ChartToolbar and InstrumentSettingsPanel (with live video/image thumbnails), whitelisted in `normalizeChartBg` (`video:fallen-knight`, `video:warrior`, `bg:rb22` via the new `CHART_BG_IMAGE` map). These inherit the existing VIP gate like the other chart backgrounds.
- **Site themes** — new premium themes **Fallen Knight**, **Warrior**, **RB22** in `THEMES`/`THEME_LABELS`/`VIP_THEMES` (+ theme-color, full CSS variable blocks, terminal pane vars, picker swatch dots). The two videos get animated `THEME_VIDEOS` backdrops behind the whole app; RB22 renders through new `THEME_IMAGES` image-backdrop support.

## Tests & verification

| Check | Result |
|---|---|
| p134 suite (extended with prop-flow + wallpaper-wiring pins) | **12/12** |
| p118 suite (pin updated for `CHART_BG_IMAGE` precedence) | 6/7 (only the pre-existing §2c) |
| Full suite | **1047/1049** |
| `tsc --noEmit` | 0 errors |
| `vite build` + `build:api` | ✓ (15.0s) |
| Forensic grep (dist + api bundles) | 0 rampex; `P2P Credit Card Transfer`, `p2p-prop`, `fallen-knight/warrior/rb22` all present |
| Live `/api/health` | 200, functions 12 |
| Live assets | `/videos/fallen-knight.mp4`, `/videos/warrior.mp4`, `/backgrounds/rb22.jpg` all **200** |
| Live `POST /api/wallet?action=p2p-prop` unauthenticated | **401** (auth-gated correctly) |
| Live `POST /api/wallet?action=p2p-config` unauthenticated | **401** |
| Browser homepage | no console errors |

## Your manual steps

1. **Deploy the RTDB rules**: `bash scripts/deploy-rules.sh` from any Firebase-authenticated machine (takes ~30s; deploys ONLY database rules and self-verifies against Firebase).
2. **Re-upload the two missing images** (GT3 RS, Force) — they arrived as one file, so only RB22 could ship. I'll wire them immediately after.
3. Optional end-to-end check of the new prop flow: buy a challenge with P2P from a user account (receipt screenshot) → approve in Owner Panel → the account appears in the user's dashboard; the coin balance stays untouched.
