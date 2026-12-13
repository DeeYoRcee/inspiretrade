# PHASE 137 — UZS line gated to Uzcard + the three wallpaper themes re-backed by the owner's images

**Date**: 2026-12-09 · **Commit**: `22099e7` (pushed `621ba68..22099e7` → origin/main) · **Vercel Production: deployed & live-verified** · Deployed-tree test suite: **1056/1057** (the single failure is the pre-existing P118 §2c car-JPEG pin, documented since P119) · tsc: 0 errors · New p137 suite: **4/4** · p136: 4/4 · p134: 12/12.

---

## 1) The UZS equivalent now shows ONLY for Uzcard (Uzbekistan) customers

The owner's report (screenshot): the `$40.00 ≈ 481,931 UZS — Exchange rate updated · open.er-api.com` block was always visible for Uzbekistan visitors. Fixed by adding a plan-level gate in `P2pDepositDialog.tsx`:

```ts
const showUzs = isUzbekistanVisitor(cfg?.country) && plan === "uzcard";
```

- **Visa selected → USD-only** (the old behaviour). **No plan picked yet → nothing shows.**
- **Uzcard selected + Uzbekistan visitor** (edge geo `UZ` or `Asia/Tashkent`/`Asia/Samarkand` timezone) → the `$X.XX ≈ N UZS` line with the discreet "Exchange rate updated …" timestamp appears under the transfer amount, the challenge price and in the confirmation view.
- Display-only, as in P136: USD amounts, the submitted POST bodies and the credited balances are untouched. No fees, no markups.

Live-verified: the deployed `P2pDepositDialog-CxZnkEBn.js` chunk contains the gating (`W=xe(s?.country)…` right after the amount parse, `d==="uzcard"`), `fxUpdated`/`fxStale`, `Tashkent`/`Samarkand`, `toFixed(2)`, `Math.round` and the `"≈ … rate … UZS"` render context.

## 2) The three new themes — polished by replacing the backgrounds with the owner's images

The owner judged the three P135 themes rough in the terminal ("tepa/past chiqib ketib qolmasdan"). Their instruction allowed replacement with the newly sent artwork, which I chose (the 720p loops can't be made crisp at any fit). **Theme ids stay stable — saved user picks keep working.**

| Theme id (stable) | Old backing | New backing (owner art, 1600×900) | New label |
|---|---|---|---|
| `fallen-knight` | fallen-knight.mp4 (720p loop, 5.5 MB) | `/backgrounds/fallen-crown.jpg` (123,991 B) | **Fallen Crown** |
| `warrior` | warrior.mp4 (720p loop, 5.0 MB) | `/backgrounds/crimson-moon.jpg` (143,426 B) | **Crimson Moon** |
| `rb22` | rb22.jpg (735×490) | `/backgrounds/gt3-rs.jpg` (130,852 B) | **GT3 RS** |

- Source images (`fallen crown.jfif`, `Без названия (2)/(3).jfif`) were upscaled to 1600×900 (LANCZOS + light unsharp mask) and re-encoded as JPEG q82.
- **Wired on every surface**: profile-background gallery, site theme backdrop (`THEME_IMAGES` — `<img>` `object-cover`, centered, under the readability veil) and the terminal chart background (both pickers + the `<img>` branch — `object-cover` fills the chart area edge-to-edge: **nothing cropped at the top/bottom, no empty bands**, on every pane size, desktop and mobile).
- **No blank layers**: `normalizeChartBg` remaps the legacy ids (`video:fallen-knight → bg:fallen-crown`, `video:warrior → bg:crimson-moon`, `bg:rb22 → bg:gt3-rs`), so any preference saved before this phase resolves to the new image.
- The retired loops (-10.6 MB) are deleted; live check: new images return 200 with the exact byte sizes, retired files serve the SPA fallback (gone).

## Concurrent-session warning (important)

While this phase ran, **a second active session was modifying the same checkout** (their WIP: Rampex re-add, terminal anim-library removal, a large PriceChart overhaul (+1185 lines), bg3d experiments, re-added car JPEGs). Consequences, handled deliberately:

- My commit was built in a **clean `git worktree` on top of `621ba68` (the verified P136 production state)** and contains **only the P137 deltas** (55 insertions / 35 deletions + 3 images). The parallel session's uncommitted WIP (~509 changed files) was **not pushed** — deploying a half-finished foreign state would have been reckless.
- The local checkout has also **diverged from origin/main**: local HEAD is an old lineage (`75ce17d`, dated 2026-11-28) that lacks P71–P136 history; everything since lives uncommitted in the working tree. Pushing that state would have regressed production massively.
- Pre-existing test failures in the main working tree (P130 Rampex/webhook pins, P118 car-JPEG pin, P124/P133 anim pins, P134 §1) all stem from that WIP; on the clean deployed tree they do not exist (Rampex §1 passes, car pin is the single documented P118 §2c → P119 exception).
- My stray-file quarantine of `bg3d-kit.ts`/`bg3d-scenes.ts` was **reverted** once their origin became clear — both files are back untouched.
- The `.jfif` uploads were used read-only; nothing in `upload/` was modified.

## Verification summary

| Check | Result |
|---|---|
| p137 suite (gating, assets, wiring on 5 surfaces, legacy remap, labels, retired files) | **4/4** |
| p136 + p134 suites on the deployed tree | 16/16 |
| Full suite on the exact deployed tree (`22099e7`, isolated worktree + linked node_modules) | **1056/1057** (only the documented P118 §2c → P119 pin) |
| TypeScript | 0 errors (my files; a parallel-session stray `three` import was reverted, not mine) |
| Live assets | fallen-crown/crimson-moon/gt3-rs.jpg → **200**, exact bytes, real JPEG; retired mp4/jpg → gone (SPA fallback) |
| Live bundle | entry + TerminalPage + profile-backgrounds chunks carry the new labels/images; **zero** `fallen-knight.mp4` references; dialog chunk carries the Uzcard gating + UZS render |
| `/api/health` | 200 |
| origin/main | `22099e7` |

## Not done

- Item «3)» of the request arrived empty — nothing was implemented for it; send the text and I'll continue.
- The parallel session's WIP was neither pushed nor modified; if it should ship, it needs its own review phase.
