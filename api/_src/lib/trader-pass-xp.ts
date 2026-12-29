import crypto from "crypto";
import {
  TRADER_PASS_REWARDS,
  traderPassRewardLabel,
  traderPassSeasonForDate,
  type TraderPassSeason,
  type TraderPassSeasonProgress,
} from "../../../shared/trader-pass";
import { pushNotif } from "./notify";

type Db = { ref: (path: string) => any };

function asSeason(raw: any, fallback: TraderPassSeason): TraderPassSeason {
  const startsAt = Number(raw?.startsAt);
  const endsAt = Number(raw?.endsAt);
  if (!Number.isFinite(startsAt) || !Number.isFinite(endsAt) || endsAt <= startsAt) return fallback;
  return {
    id: fallback.id,
    number: fallback.number,
    name: typeof raw?.name === "string" && raw.name.trim() ? raw.name.trim().slice(0, 40) : fallback.name,
    startsAt,
    endsAt,
  };
}

export async function resolveTraderPassSeason(db: Db, now: number): Promise<TraderPassSeason> {
  const fallback = traderPassSeasonForDate(now);
  const configured = (await db.ref(`traderPassSeasons/${fallback.id}`).get()).val();
  return asSeason(configured, fallback);
}

export function traderPassEventKey(source: string, refKey: string): string {
  return crypto.createHash("sha256").update(`${source}\u0000${refKey}`).digest("hex");
}

export async function notifyPendingTraderPassLevels(
  db: Db,
  uid: string,
  season: TraderPassSeason,
  progress: TraderPassSeasonProgress | undefined,
  now: number,
): Promise<void> {
  for (const [levelKey, notification] of Object.entries<any>(progress?.notifications || {})) {
    if (notification?.status !== "pending") continue;
    const level = Number(levelKey);
    const entry = TRADER_PASS_REWARDS[level - 1];
    if (!entry) continue;
    await pushNotif(db, uid, `traderpass_${season.id}_level_${level}`, {
      category: "levels",
      priority: "important",
      title: `TRADER PASS LEVEL ${level} UNLOCKED`,
      body: `${traderPassRewardLabel(entry.reward)} is unlocked on your Premium reward track.`,
      url: "/rewards",
      at: Number(notification.createdAt) || now,
    });
  }
}
