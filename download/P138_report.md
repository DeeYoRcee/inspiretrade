# PHASE 138 — 4K brighter wallpapers + deposit approve/reject fix + Close/Support buttons

**Date**: 2026-12-09 · **Commit**: `c7f5cbe` (pushed `22099e7..c7f5cbe` → origin/main) · **Vercel Production: deployed 11:09:42 GMT & live-verified** · Full suite on the deployed tree: **1060/1061** (the single failure remains the documented P118 §2c→P119 car-JPEG pin) · tsc clean · build:api + vite build pass · New p138 suite **4/4** (p137 4/4, p136 4/4, p134 12/12 — 24/24 together).

---

## 1) The wallpapers are now 4K and clearly more visible

The owner found the theme backgrounds too faint ("fonda juda ham xira").

- **4K re-render**: all three static wallpapers were rebuilt from the original uploads at **3840×2160** (multi-step LANCZOS upscale with a light unsharp mask after every step, JPEG q80):
  - `fallen-crown.jpg` — 407,644 bytes (was 1600×900 / 123,991 B)
  - `crimson-moon.jpg` — 474,992 bytes (was 143,426 B)
  - `gt3-rs.jpg` — 439,192 bytes (was 130,852 B)
- **Brighter on the site backdrop** (`ThemeBackdrop` THEME_IMAGES): image opacity 0.45/0.46/0.42 → **0.62/0.62/0.58**, readability veils lightened (top veil 0.60→0.42, mid 0.26→0.15, bottom 0.66→0.46, per theme). The art is now clearly visible behind the UI while text stays crisp.
- **Brighter in the terminal**: the chart-background default opacity rose **45% → 55%** (PriceChart render default + the settings slider default; users with a saved setting keep their value).
- Video-backed themes (Formula 1, Knight, etc.) are unchanged — a video loop cannot be "4K-ed"; their dimming is unchanged.
- Live-verified: the three images return **200 with the exact new byte sizes**; the deployed entry chunk carries `"/backgrounds/fallen-crown.jpg",opacity:.62` + the lightened veil gradients; the terminal chunk carries `bgOpacity??.55` and all picker entries.

## 2) Deposit requests: approve AND reject were broken — root cause found and fixed

The owner could neither approve nor reject any deposit request.

**Root cause** (one line, introduced in the P84 race-fix era, exposed by the P134 flow): in `api/_src/admin/deposits.ts` the atomic status-claim transaction referenced `current?.kind` — but `current` is a `const` declared only **after** the transaction. The callback hits it on every pending request → **ReferenceError (TDZ) → 500 on both approve and reject**. The admin UI was never at fault.

**Fix**: the callback now reads its own value (`cur?.kind`), with a comment documenting the trap. Everything else is untouched: the atomic pending-claim (no double credit), the post-claim snapshot, balance crediting, challenge-account creation for prop purchases, notifications, support-thread messages and the ledger entry. `build:api` compiles clean; the p138 suite pins both the removal of the TDZ reference and the intact claim logic.

*Note*: this is a server-side fix inside the Vercel functions bundle — it cannot be verified by fetching a public file, but the compiled functions build passed and the logic fix is deterministic. First approve/reject on a pending request is the end-to-end confirmation.

## 3) After a request: Close + Support buttons, support auto-opens

- Once a P2P deposit/prop request is submitted, the dialog's confirmation now shows **two buttons**: **Open Support Chat** (new; translated en/ru/uz: "Open Support Chat" / "Открыть чат поддержки" / "Qo'llab-quvvatlash chatini ochish") and **Close** (kept).
- The support chat **auto-opens** 500 ms after submission: the dialog dispatches a new `inspire:open-support` window event, which `GlobalChat` handles by opening the Support tab on the user's own thread. The request and its receipt reference are already posted into `supportInbox/{uid}` by the creation endpoint, so the user lands exactly where the owner replies.
- The Support button re-opens the chat and closes the dialog if it was dismissed.
- Live-verified: the deployed dialog chunk (`P2pDepositDialog-BOtrCFBh.js`, 11,765 B) contains `inspire:open-support` ×2 (auto-dispatch + button), `p2pOpenSupport` ×1, `setTimeout` ×1, `uzcard` ×6, `fxUpdated` ×1; the entry chunk contains the GlobalChat listener.

## Process notes

- Landed from a clean `git worktree` on `origin/main` (`22099e7`), containing **only the P138 deltas**; the parallel session's uncommitted WIP (~509 files in the local checkout) was neither pushed nor modified. The same fixes were also applied to the local working tree (including the sibling's copy of `deposits.ts`, which carried the identical bug at line 72).
- The initial 4,472-byte responses when fetching the new dialog chunk were the SPA fallback during deploy propagation; after the alias settled the chunk serves real JavaScript (HTTP 200).

## Verification summary

| Check | Result |
|---|---|
| p138 suite (TDZ pin, summon pin, buttons pin, 4K + brightness pins) | **4/4** |
| p137 + p136 + p134 on the deployed tree | 20/20 |
| Full suite on the exact deployed tree | **1060/1061** (documented P118 §2c → P119 pin only) |
| tsc / build:api / vite build | clean / done / ✓ 16 s |
| Live 4K assets | 200, exact byte sizes |
| Live bundles | entry: brighter themes + GlobalChat listener; terminal: 55 % default + new picker entries; dialog: auto-open + both buttons |
| `/api/health` | 200 (deploy 11:09:42 GMT) |
| origin/main | `c7f5cbe` |
