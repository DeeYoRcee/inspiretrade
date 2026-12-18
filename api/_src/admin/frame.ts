/**
 * P75 — profile frames: equip / clear, dispatched through
 * /api/admin?action=frame-equip|frame-clear|frame-role
 * (Vercel Hobby allows max 12 functions, so it lives inside the admin
 * function like the case factory).
 *
 *   ?action=frame-equip  POST { frame: "<catalog id>" }
 *   ?action=frame-clear  POST {}
 *   ?action=frame-role   GET  → { superAdmin } — lets the gallery show the
 *                          exclusive CEO card ONLY to authorized accounts
 *
 * Storage: RTDB frames/<uid> = { frame, updatedAt }. The rules file gives
 * clients read-own ONLY and NO write path at all, so this API is the single
 * writer (the admin SDK bypasses rules; every direct client write is denied).
 *
 * CEO exclusivity is enforced SERVER-SIDE, never in the frontend: the
 * "ceo" frame requires the caller's resolved admin role to be super_admin
 * (RTDB adminRoles/<uid>, or the bootstrapped first ADMIN_EMAILS entry —
 * the existing trusted role system, platform.ts). A normal user cannot
 * obtain the frame by forging requests, editing browser state or writing
 * RTDB nodes: rules deny direct writes to frames/ and publicProfiles.frame
 * validates against the server-owned value.
 */
import { handle, requireUser, assertPost, rtdb, HttpError, logLedger } from "../lib/firebase";
import { getAdminRole, writeAdminAlert } from "../lib/platform";
import { vipEntitlement } from "../lib/vip";
import { FRAMES, frameLockedForLevel } from "../../../shared/frames";
import { prestigeUnlocked } from "../lib/prestige.ts";
import { levelForXp } from "../../../shared/xp";

function safeParse(raw: string): any {
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

function getBody(req: any): any {
  const body = typeof req.body === "string" ? safeParse(req.body) : req.body;
  return body || {};
}

function getAction(req: any): string {
  try {
    const url = new URL(req.url || "/", "http://localhost");
    const q = url.searchParams.get("action");
    if (q) return String(q);
  } catch {
    // fall through to body
  }
  return String(getBody(req)?.action || "");
}

const frame_default = handle(async (req, res) => {
  const user = await requireUser(req);
  const action = getAction(req);
  const body = getBody(req);

  if (action === "frame-role") {
    const role = await getAdminRole(user);
    res.status(200).json({ ok: true, superAdmin: role === "super_admin" });
    return;
  }

  assertPost(req);
  if (action === "frame-clear") {
    // P184 (owner) — optional { slot: "frame" | "ring" } clears ONLY that
    // slot (rings and frames clear independently); no slot keeps the legacy
    // whole-node clear for old callers.
    const slot = body?.slot === "ring" || body?.slot === "frame" ? body.slot : null;
    if (slot) {
      await rtdb().ref(`frames/${user.uid}/${slot}`).remove();
      await logLedger({ type: "frame_clear", uid: user.uid, slot });
      res.status(200).json({ ok: true, frame: null, slot });
      return;
    }
    await rtdb().ref(`frames/${user.uid}`).remove();
    await logLedger({ type: "frame_clear", uid: user.uid });
    res.status(200).json({ ok: true, frame: null });
    return;
  }

  if (action === "frame-equip") {
    const id = String(body?.frame || "");
    const def = FRAMES.find((f) => f.id === id);
    if (!def) throw new HttpError(400, "BAD_FRAME", "Unknown frame");
    // P112 — milestone frames (rookie/contender/apex/expert/pro) are locked
    // behind their trader level. The level is NEVER taken from the request:
    // it is re-derived here from the server-only economy/{uid} xp with the
    // same shared math the XP engine uses, so editing browser state, the
    // payload or RTDB directly cannot unlock a frame (rules deny client
    // writes to economy/). Equipped frames are not swept retroactively.
    if (frameLockedForLevel(def, levelForXp(Number((await rtdb().ref(`economy/${user.uid}`).get()).val()?.xp) || 0))) {
      await writeAdminAlert(
        {
          type: "suspicious_activity",
          severity: "warning",
          uid: user.uid,
          text: `Below-level attempt to equip the level-${def.minLevel} "${def.id}" frame`,
        },
        `frame-${def.id}-${user.uid}`,
      );
      throw new HttpError(403, "FRAME_LOCKED", `This frame unlocks at trader level ${def.minLevel}`);
    }
    // P89 — the VIP frame requires an ACTIVE premium membership (server
    // truth via the same entitlement every VIP gate uses); the membership
    // expiry sweeps remove it automatically, this gate closes the loop
    // P184 (owner) — PRESTIGE cosmetics require the lifetime-profit grant
    // marker (economy/{uid}/xpGrants/prestige/<tier>, written exactly once
    // by lib/prestige.ts). No marker → no equip, audited like the other gates.
    if (def.prestige && !(await prestigeUnlocked(user.uid, def.prestige))) {
      await writeAdminAlert(
        {
          type: "suspicious_activity",
          severity: "warning",
          uid: user.uid,
          text: `Attempt to equip the locked prestige "${def.id}" without the grant`,
        },
        `frame-${def.id}-${user.uid}`,
      );
      throw new HttpError(403, "FRAME_LOCKED", "This prestige cosmetic is not unlocked yet");
    }
    if (def.vipOnly && !(await vipEntitlement(user.uid))) {
      await writeAdminAlert(
        {
          type: "suspicious_activity",
          severity: "warning",
          uid: user.uid,
          text: `Non-VIP attempted to equip the membership-only "${def.id}" frame`,
        },
        `frame-${def.id}-${user.uid}`,
      );
      throw new HttpError(403, "FRAME_FORBIDDEN", "This frame requires an active Premium membership");
    }
    if (def.exclusive) {
      const role = await getAdminRole(user);
      if (role !== "super_admin") {
        // audit the attempt, then refuse — never trust the client
        await writeAdminAlert(
          {
            type: "suspicious_activity",
            severity: "warning",
            uid: user.uid,
            text: `Non-super-admin attempted to equip the exclusive "${def.id}" frame`,
          },
          `frame-${def.id}-${user.uid}`,
        );
        throw new HttpError(403, "FRAME_FORBIDDEN", "This frame is exclusive to the InspireTrade CEO account");
      }
    }
    // P121 — AWARD frames (Trader of the Week/Month/Year): previewable in the
    // gallery, equippable ONLY after the OWNER granted the award explicitly
    // (RTDB awards/<uid>/<frameId> = true — written by the admin SDK, no
    // client write path). Nothing grants them automatically.
    if (def.award) {
      const granted = (await rtdb().ref(`awards/${user.uid}/${def.id}`).get()).val();
      if (!granted) {
        await writeAdminAlert(
          {
            type: "suspicious_activity",
            severity: "warning",
            uid: user.uid,
            text: `Non-granted attempt to equip the award "${def.id}" frame`,
          },
          `frame-${def.id}-${user.uid}`,
        );
        throw new HttpError(403, "AWARD_NOT_GRANTED", "This award frame has not been granted to your account");
      }
    }
    // P184 (owner) — RINGS and FRAMES are TWO SEPARATE slots. The slot comes
    // from the CATALOG (def.kind — never from the client): kind "ring" equips
    // the circular avatar ring (frames/<uid>/ring), everything else equips the
    // rectangular card frame (frames/<uid>/frame). The OTHER slot is
    // preserved, so a ring can be worn together with a frame and equipping
    // one never overwrites the other.
    const slot = def.kind === "ring" ? "ring" : "frame";
    const prev = (await rtdb().ref(`frames/${user.uid}`).get()).val() || {};
    // P184 — legacy self-heal: the old single-slot behavior could leave a
    // ring id inside the frame slot (or a frame id in the ring slot). Move
    // each id to its proper slot before the merged write so equipping one
    // item also repairs the other slot instead of propagating the mix-up.
    const fixed: Record<string, unknown> = { ...prev };
    if (typeof fixed.frame === "string" && fixed.frame) {
      const fd = FRAMES.find((f) => f.id === fixed.frame);
      if ((fd?.kind ?? "frame") !== "frame") {
        if (!fixed.ring) fixed.ring = fixed.frame;
        fixed.frame = null;
      }
    }
    if (typeof fixed.ring === "string" && fixed.ring) {
      const rd = FRAMES.find((f) => f.id === fixed.ring);
      if ((rd?.kind ?? "frame") === "frame") {
        if (!fixed.frame) fixed.frame = fixed.ring;
        fixed.ring = null;
      }
    }
    await rtdb().ref(`frames/${user.uid}`).set({
      ...fixed,
      [slot]: def.id,
      updatedAt: Date.now(),
    });
    await logLedger({ type: "frame_equip", uid: user.uid, frame: def.id, slot, kind: def.kind ?? "frame" });
    res.status(200).json({ ok: true, frame: def.id, slot });
    return;
  }

  throw new HttpError(400, "BAD_ACTION", "Unknown frame action (use frame-equip|frame-clear|frame-role)");
});

export default frame_default;
