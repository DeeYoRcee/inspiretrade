/**
 * market-status — thin client wrapper over the SHARED authoritative module
 * (shared/market-hours.ts). Phase 27: one source of truth for market hours —
 * the same NY-wall-clock, DST-correct logic guards backend orders and drives
 * every client indicator. Kept exports stable for existing consumers
 * (Watchlist, InstrumentExplorer, TerminalSettingsDialog, PriceChart badge).
 */
import { marketHours, nextOpen } from "../../../shared/market-hours.ts";
/** Legacy boolean view used by watchlist dots and the feed badge. */
export function marketStatus(symbol, at = Date.now()) {
    return marketHours(symbol, at).open ? "open" : "closed";
}
/** Full info for the trading panel banner + countdown. */
export function marketHoursInfo(symbol, at = Date.now()) {
    return marketHours(symbol, at);
}
export { nextOpen };
