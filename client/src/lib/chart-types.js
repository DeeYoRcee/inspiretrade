export const CHART_TYPE_KEY = "it_chart_type";
export function loadChartType() {
    try {
        const v = localStorage.getItem(CHART_TYPE_KEY);
        if (v === "candles" || v === "hollow" || v === "bars" || v === "baseline" || v === "line" || v === "area" || v === "heikin")
            return v;
    }
    catch { /* private mode */ }
    return "candles";
}
export function saveChartType(t) {
    try {
        localStorage.setItem(CHART_TYPE_KEY, t);
    }
    catch { /* private mode */ }
}
