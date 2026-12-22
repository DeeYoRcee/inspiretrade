/**
 * P112 — MT5-style SL/TP chart lines.
 *
 * A tiny shared session store bridging the order surfaces (the chart SELL/BUY
 * ticket, the order panel) and the PRICE CHART: a surface starts a "session"
 * with SL/TP lines, the chart renders them as draggable horizontal lines
 * (drag = set the level, exactly like MT5), and the dropped price flows back
 * into the session. Ticket sessions feed the order's sl/tp on submit; modify
 * sessions commit straight to the server (modifyPosition / modifyOrder) when
 * the drag ends.
 *
 * Only ONE session exists at a time (the newest wins) — the chart renders it
 * only when the session symbol matches the chart's instrument.
 */

export type OrderLineField = "sl" | "tp";

export interface ChartLineItem {
  field: OrderLineField;
  /** null = not placed yet — the chart seeds it at a sensible offset */
  price: number | null;
}

export interface ChartLineSession {
  scope: "ticket" | "modify";
  /** wire symbol the lines are priced on */
  symbol: string;
  /** P210 — ticket scope: the order side the lines will ride with. SL/TP seed
   *  directions are side-aware: BUY = SL below / TP above, SELL mirrored. */
  side?: "buy" | "sell";
  lines: ChartLineItem[];
  /** modify-only: what to commit on drop */
  kind?: "position" | "order";
  targetId?: string;
  accountId?: string;
}

let session: ChartLineSession | null = null;
const subs = new Set<() => void>();

function emit() {
  for (const fn of [...subs]) {
    try { fn(); } catch { /* subscriber gone */ }
  }
}

export const chartOrderLines = {
  get(): ChartLineSession | null {
    return session;
  },
  subscribe(fn: () => void): () => void {
    subs.add(fn);
    return () => subs.delete(fn);
  },
  /** ticket scope: both lines, seeded from the ticket's current sl/tp */
  startTicket(symbol: string, sl: number | null, tp: number | null, side: "buy" | "sell" = "buy") {
    session = {
      scope: "ticket",
      symbol,
      side,
      lines: [
        { field: "sl", price: sl },
        { field: "tp", price: tp },
      ],
    };
    emit();
  },
  /** ticket scope: toggle one line on/off (price kept when re-enabled) */
  setTicketLine(symbol: string, field: OrderLineField, active: boolean, seedPrice: number | null, side?: "buy" | "sell") {
    const same = session?.scope === "ticket" && session.symbol === symbol ? session : null;
    const rest = (same?.lines ?? []).filter((l) => l.field !== field);
    const lines = active ? [...rest, { field, price: seedPrice ?? null }] : rest;
    session = lines.length ? { scope: "ticket", symbol, lines, side: side ?? same?.side ?? "buy" } : null;
    emit();
  },
  /** modify scope: ONE line for an existing position/order level */
  startModify(symbol: string, opts: { kind: "position" | "order"; targetId: string; accountId: string; field: OrderLineField; price: number | null }) {
    session = {
      scope: "modify",
      symbol,
      kind: opts.kind,
      targetId: opts.targetId,
      accountId: opts.accountId,
      lines: [{ field: opts.field, price: opts.price }],
    };
    emit();
  },
  /** chart-side drag: update one line's price (live while dragging) */
  setPrice(field: OrderLineField, price: number) {
    if (!session) return;
    session = { ...session, lines: session.lines.map((l) => (l.field === field ? { ...l, price } : l)) };
    emit();
  },
  stop() {
    if (!session) return;
    session = null;
    emit();
  },
};

/** line colors — SL red / TP green, matching the blotter + ticket palette */
export const ORDER_LINE_COLORS: Record<OrderLineField, string> = { sl: "#ef4444", tp: "#22c55e" };
export const ORDER_LINE_LABELS: Record<OrderLineField, string> = { sl: "SL", tp: "TP" };
