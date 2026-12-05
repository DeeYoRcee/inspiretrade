/**
 * P111 — Binance crypto/perp price fetch with a ban-aware circuit breaker.
 *
 * Extracted from prices.ts as a PURE service (injectable fetch + clock, zero
 * Firebase imports) so the behavior is unit-tested. Binance escalates IP bans
 * (HTTP 418 / code -1003 "banned until …") when an IP hammers the public REST
 * endpoints — and when the Vercel egress IP got banned, EVERY read needing a
 * crypto mid failed with a 5xx, because the crypto branch was the only getMids
 * branch whose throw escaped (accounts, evaluate, quotes — the whole terminal
 * went down). Two defenses:
 *   1. the circuit opens on a failed batch (60s base, ×2 per consecutive
 *      failure, 10-minute cap) so a banned IP is not re-hit by every incoming
 *      request — each re-hit prolongs the ban;
 *   2. failures THROW to the caller, and prices.ts serves the last-known
 *      cached mid flagged `stale` — reads degrade honestly, they never 5xx.
 */
export type FetchJson = (url: string, timeoutMs?: number) => Promise<any>;

const SPOT_HOSTS = ["api.binance.com", "data-api.binance.vision"];

export interface CryptoPriceService {
  /** Fresh mids keyed by BINANCE symbol (XAUUSDT, BTCUSDT, …). Throws when
   *  every host failed or the circuit is open — caller must fall back. */
  fetchMids(futSyms: string[], spotSyms: string[]): Promise<Record<string, number>>;
  /** Epoch-ms until which fetchMids refuses to hit Binance at all. */
  readonly circuitOpenUntil: number;
}

export function createCryptoPriceService(
  fetchJson: FetchJson,
  now: () => number = () => Date.now(),
): CryptoPriceService {
  let circuitOpenUntil = 0;
  let failStreak = 0;
  return {
    get circuitOpenUntil() {
      return circuitOpenUntil;
    },
    async fetchMids(futSyms: string[], spotSyms: string[]): Promise<Record<string, number>> {
      if (now() < circuitOpenUntil) throw new Error("binance circuit-open");
      const out: Record<string, number> = {};
      let lastErr: unknown = null;
      // futures perps (XAUUSDT): one weight-cheap call returns every symbol;
      // its failure must never block the spot batch
      if (futSyms.length) {
        try {
          const arr: any[] = await fetchJson(`https://fapi.binance.com/fapi/v1/ticker/price`);
          for (const row of arr) {
            if (futSyms.includes(row.symbol) && Number.isFinite(+row.price)) out[row.symbol] = +row.price;
          }
        } catch (e) {
          lastErr = e;
        }
      }
      if (spotSyms.length) {
        const q = encodeURIComponent(JSON.stringify(spotSyms));
        for (const host of SPOT_HOSTS) {
          try {
            const arr: any[] = await fetchJson(`https://${host}/api/v3/ticker/price?symbols=${q}`);
            for (const row of arr) if (Number.isFinite(+row.price)) out[row.symbol] = +row.price;
            lastErr = null;
            break;
          } catch (e) {
            lastErr = lastErr ?? e;
          }
        }
      }
      if (!Object.keys(out).length) {
        failStreak += 1;
        circuitOpenUntil = now() + Math.min(60_000 * 2 ** (failStreak - 1), 600_000);
        throw lastErr ?? new Error("binance unreachable");
      }
      failStreak = 0;
      circuitOpenUntil = 0;
      return out;
    },
  };
}
