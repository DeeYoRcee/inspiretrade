/**
 * P202 — the NEW YEAR GARLAND: a drooping cable strung with twinkling
 * festive lights, rendered edge-to-edge via the caller's negative margins.
 * Pure CSS (no assets, no layout impact), pointer-events-none, and the
 * twinkle honors the global reduced-motion contract (it simply never runs).
 */
const BULB_COLORS = ["#ff5d5d", "#ffd166", "#4ade80", "#60a5fa", "#f472b6", "#22d3ee"];

export function NewYearGarland({ className, bulbs = 16 }: { className?: string; bulbs?: number }) {
  return (
    <div className={`ny-garland pointer-events-none select-none ${className ?? ""}`} aria-hidden>
      <div className="relative h-6 w-full">
        {/* the cable — two shallow arcs meeting mid-width */}
        <svg className="absolute inset-x-0 top-0.5 h-3 w-full" viewBox="0 0 1000 24" preserveAspectRatio="none">
          <path d="M0 2 Q 250 22 500 12 T 1000 2" fill="none" stroke="rgba(255,255,255,0.26)" strokeWidth="1.5" />
        </svg>
        <div className="absolute inset-x-5 top-2 flex items-start justify-between">
          {Array.from({ length: bulbs }, (_, i) => {
            const color = BULB_COLORS[i % BULB_COLORS.length];
            return (
              <span
                key={i}
                className="ny-bulb block h-2 w-2 rounded-full"
                style={{
                  background: color,
                  boxShadow: `0 0 8px 1px ${color}88`,
                  transform: `translateY(${i % 2 ? 3 : 0}px)`,
                  animation: `ny-twinkle 2.4s ease-in-out ${((i % 6) * 0.4).toFixed(1)}s infinite`,
                  opacity: 0.85,
                }}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}
