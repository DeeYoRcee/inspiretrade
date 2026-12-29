export type TraderPassCase = "trading" | "inspire" | "gold";

export type TraderPassReward =
  | { kind: "case"; caseType: TraderPassCase; quantity: number }
  | { kind: "fragment"; accountSize: 5000 | 10000 | 25000; denominator: 7 | 8; quantity: 1 }
  | { kind: "prop"; accountSize: 5000 | 25000 };

export interface TraderPassLevelReward {
  level: number;
  xp: number;
  reward: TraderPassReward;
}

export interface TraderPassSeason {
  id: string;
  number: number;
  name: string;
  startsAt: number;
  endsAt: number;
}

export interface TraderPassSeasonProgress {
  seasonId: string;
  seasonName: string;
  startsAt: number;
  endsAt: number;
  seasonXp: number;
  level: number;
  events: Record<string, { source: string; at: number; xp: number }>;
  notifications: Record<string, { status: "pending" | "seen"; createdAt: number; seenAt?: number }>;
}

const CASE_REWARDS: Record<TraderPassCase, TraderPassReward> = {
  inspire: { kind: "case", caseType: "inspire", quantity: 1 },
  gold: { kind: "case", caseType: "gold", quantity: 1 },
  trading: { kind: "case", caseType: "trading", quantity: 1 },
};

const caseReward = (caseType: TraderPassCase, quantity = 1): TraderPassReward => ({
  kind: "case",
  caseType,
  quantity,
});
const fragmentReward = (
  accountSize: 5000 | 10000 | 25000,
  denominator: 7 | 8,
): TraderPassReward => ({ kind: "fragment", accountSize, denominator, quantity: 1 });
const propReward = (accountSize: 5000 | 25000): TraderPassReward => ({ kind: "prop", accountSize });

export const TRADER_PASS_REWARDS: readonly TraderPassLevelReward[] = [
  { level: 1, xp: 100, reward: caseReward("trading") },
  { level: 2, xp: 200, reward: caseReward("inspire") },
  { level: 3, xp: 300, reward: caseReward("gold") },
  { level: 4, xp: 400, reward: caseReward("trading") },
  { level: 5, xp: 500, reward: fragmentReward(5000, 7) },
  { level: 6, xp: 600, reward: caseReward("inspire") },
  { level: 7, xp: 700, reward: caseReward("gold") },
  { level: 8, xp: 800, reward: caseReward("trading") },
  { level: 9, xp: 900, reward: caseReward("inspire") },
  { level: 10, xp: 1000, reward: fragmentReward(10000, 7) },
  { level: 11, xp: 1100, reward: caseReward("gold") },
  { level: 12, xp: 1200, reward: caseReward("trading") },
  { level: 13, xp: 1300, reward: caseReward("inspire") },
  { level: 14, xp: 1400, reward: caseReward("gold") },
  { level: 15, xp: 1500, reward: fragmentReward(25000, 7) },
  { level: 16, xp: 1600, reward: caseReward("trading", 2) },
  { level: 17, xp: 1700, reward: caseReward("inspire", 2) },
  { level: 18, xp: 1800, reward: caseReward("gold", 2) },
  { level: 19, xp: 1900, reward: caseReward("trading", 2) },
  { level: 20, xp: 2000, reward: fragmentReward(5000, 8) },
  { level: 21, xp: 2100, reward: caseReward("inspire", 2) },
  { level: 22, xp: 2200, reward: caseReward("gold", 2) },
  { level: 23, xp: 2300, reward: caseReward("trading", 2) },
  { level: 24, xp: 2400, reward: caseReward("inspire", 2) },
  { level: 25, xp: 2500, reward: fragmentReward(10000, 8) },
  { level: 26, xp: 2600, reward: caseReward("gold", 3) },
  { level: 27, xp: 2700, reward: caseReward("trading", 3) },
  { level: 28, xp: 2800, reward: caseReward("inspire", 3) },
  { level: 29, xp: 2900, reward: caseReward("gold", 3) },
  { level: 30, xp: 3000, reward: propReward(5000) },
  { level: 31, xp: 3100, reward: caseReward("trading", 3) },
  { level: 32, xp: 3200, reward: caseReward("inspire", 3) },
  { level: 33, xp: 3300, reward: caseReward("gold", 3) },
  { level: 34, xp: 3400, reward: caseReward("trading", 3) },
  { level: 35, xp: 3500, reward: fragmentReward(25000, 8) },
  { level: 36, xp: 3600, reward: caseReward("inspire", 4) },
  { level: 37, xp: 3700, reward: caseReward("gold", 4) },
  { level: 38, xp: 3800, reward: caseReward("trading", 4) },
  { level: 39, xp: 3900, reward: caseReward("inspire", 4) },
  { level: 40, xp: 4000, reward: caseReward("inspire", 10) },
  { level: 41, xp: 4100, reward: caseReward("gold", 4) },
  { level: 42, xp: 4200, reward: caseReward("trading", 4) },
  { level: 43, xp: 4300, reward: caseReward("inspire", 4) },
  { level: 44, xp: 4400, reward: caseReward("gold", 4) },
  { level: 45, xp: 4500, reward: caseReward("gold", 10) },
  { level: 46, xp: 4600, reward: caseReward("trading", 5) },
  { level: 47, xp: 4700, reward: caseReward("inspire", 5) },
  { level: 48, xp: 4800, reward: caseReward("gold", 5) },
  { level: 49, xp: 4900, reward: caseReward("trading", 5) },
  { level: 50, xp: 5000, reward: propReward(25000) },
];

export const TRADER_PASS_MAX_LEVEL = 50;
export const TRADER_PASS_XP_PER_LEVEL = 100;
export const TRADER_PASS_PRICE_USD = 9.99;
export const TRADER_PASS_BASE_STARTS_AT = Date.UTC(2027, 0, 1);

export function traderPassLevelForXp(xp: number): number {
  return Math.min(TRADER_PASS_MAX_LEVEL, Math.floor(Math.max(0, Number(xp) || 0) / TRADER_PASS_XP_PER_LEVEL));
}

export function traderPassSeasonForDate(now: number): TraderPassSeason {
  const base = new Date(TRADER_PASS_BASE_STARTS_AT);
  const date = new Date(now);
  const monthsFromBase = (date.getUTCFullYear() - base.getUTCFullYear()) * 12 + date.getUTCMonth() - base.getUTCMonth();
  const number = Math.max(1, monthsFromBase + 1);
  const monthIndex = number - 1;
  const startsAt = Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + monthIndex, 1);
  const endsAt = Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + monthIndex + 1, 1);
  return {
    id: `season-${number}`,
    number,
    name: `SEASON ${number}`,
    startsAt,
    endsAt,
  };
}

export function traderPassSeasonStatus(season: TraderPassSeason, now: number): "upcoming" | "active" | "ended" {
  if (now < season.startsAt) return "upcoming";
  if (now >= season.endsAt) return "ended";
  return "active";
}

export function traderPassPaymentMatches(
  payment: {
    id?: unknown;
    status?: unknown;
    currency?: unknown;
    total?: unknown;
    refunded_amount?: unknown;
    refunded_at?: unknown;
  },
  checkout: {
    mode?: unknown;
    plan?: { id?: unknown } | null;
    metadata?: Record<string, unknown> | null;
  },
  variantId: string,
): boolean {
  const metadata = checkout.metadata || {};
  return typeof payment.id === "string"
    && payment.id.length > 0
    && payment.status === "paid"
    && String(payment.currency || "").toLowerCase() === "usd"
    && Number(payment.total) === TRADER_PASS_PRICE_USD
    && !(Number(payment.refunded_amount) > 0)
    && !payment.refunded_at
    && checkout.mode === "payment"
    && checkout.plan?.id === variantId
    && metadata.product === "trader_pass"
    && typeof metadata.firebaseUid === "string"
    && metadata.firebaseUid.length > 0
    && metadata.firebaseUid.length <= 128
    && typeof metadata.traderPassSeasonId === "string"
    && /^season-\d+$/.test(metadata.traderPassSeasonId);
}

export function applyTraderPassXp(
  progressBySeason: Record<string, TraderPassSeasonProgress>,
  season: TraderPassSeason,
  source: string,
  eventKey: string,
  xp: number,
  now: number,
): Record<string, TraderPassSeasonProgress> {
  if (traderPassSeasonStatus(season, now) !== "active" || !Number.isFinite(xp) || xp <= 0) return progressBySeason;
  const previous = progressBySeason[season.id] || {
    seasonId: season.id,
    seasonName: season.name,
    startsAt: season.startsAt,
    endsAt: season.endsAt,
    seasonXp: 0,
    level: 0,
    events: {},
    notifications: {},
  };
  if (previous.events?.[eventKey]) return progressBySeason;
  const amount = Math.floor(xp);
  if (amount <= 0) return progressBySeason;
  const seasonXp = Math.max(0, Number(previous.seasonXp) || 0) + amount;
  const level = traderPassLevelForXp(seasonXp);
  const notifications = { ...(previous.notifications || {}) };
  const previousLevel = traderPassLevelForXp(Number(previous.seasonXp) || 0);
  for (let unlocked = previousLevel + 1; unlocked <= level; unlocked += 1) {
    notifications[String(unlocked)] = notifications[String(unlocked)] || { status: "pending", createdAt: now };
  }
  return {
    ...progressBySeason,
    [season.id]: {
      ...previous,
      seasonId: season.id,
      seasonName: season.name,
      startsAt: season.startsAt,
      endsAt: season.endsAt,
      seasonXp,
      level,
      events: { ...(previous.events || {}), [eventKey]: { source, at: now, xp: amount } },
      notifications,
    },
  };
}

export function traderPassRewardLabel(reward: TraderPassReward): string {
  if (reward.kind === "case") {
    const names: Record<TraderPassCase, string> = {
      trading: "Trading Case",
      inspire: "Inspire Case",
      gold: "Gold Case",
    };
    return `${reward.quantity} ${names[reward.caseType]}${reward.quantity === 1 ? "" : "s"}`;
  }
  if (reward.kind === "fragment") {
    return `1/${reward.denominator} fragment of a $${reward.accountSize.toLocaleString("en-US")} Prop Account (2-Step)`;
  }
  return `Complete $${reward.accountSize.toLocaleString("en-US")} Prop Account — 2-Step (Default Rules)`;
}
