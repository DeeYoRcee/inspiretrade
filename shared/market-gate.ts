/**
 * P80 §5 — the seller unlock constant shared by the API gate and the UI.
 * Lives in its own tiny module because api/_src/market/list.ts imports the
 * server side and the client imports the same value — one number, one truth.
 */
export const SELL_UNLOCK_LEVEL = 5;
