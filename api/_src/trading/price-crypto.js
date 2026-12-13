const SPOT_HOSTS = ["api.binance.com", "data-api.binance.vision"];
export function createCryptoPriceService(fetchJson, now = () => Date.now()) {
    let circuitOpenUntil = 0;
    let failStreak = 0;
    return {
        get circuitOpenUntil() {
            return circuitOpenUntil;
        },
        async fetchMids(futSyms, spotSyms) {
            if (now() < circuitOpenUntil)
                throw new Error("binance circuit-open");
            const out = {};
            let lastErr = null;
            // futures perps (XAUUSDT): one weight-cheap call returns every symbol;
            // its failure must never block the spot batch
            if (futSyms.length) {
                try {
                    const arr = await fetchJson(`https://fapi.binance.com/fapi/v1/ticker/price`);
                    for (const row of arr) {
                        if (futSyms.includes(row.symbol) && Number.isFinite(+row.price))
                            out[row.symbol] = +row.price;
                    }
                }
                catch (e) {
                    lastErr = e;
                }
            }
            if (spotSyms.length) {
                const q = encodeURIComponent(JSON.stringify(spotSyms));
                for (const host of SPOT_HOSTS) {
                    try {
                        const arr = await fetchJson(`https://${host}/api/v3/ticker/price?symbols=${q}`);
                        for (const row of arr)
                            if (Number.isFinite(+row.price))
                                out[row.symbol] = +row.price;
                        lastErr = null;
                        break;
                    }
                    catch (e) {
                        lastErr = lastErr ?? e;
                    }
                }
            }
            if (!Object.keys(out).length) {
                failStreak += 1;
                circuitOpenUntil = now() + Math.min(60000 * 2 ** (failStreak - 1), 600000);
                throw lastErr ?? new Error("binance unreachable");
            }
            failStreak = 0;
            circuitOpenUntil = 0;
            return out;
        },
    };
}
