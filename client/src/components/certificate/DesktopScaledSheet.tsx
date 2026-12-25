import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * P192 R1 (owner) — the performance calendar must look like the DESKTOP
 * version on phones too: the real 1000px-wide A4-landscape sheet rendered at
 * its desktop proportions and scaled down to the viewport width. The old
 * phone render stretched vertically (46px day cells on a narrow column), so
 * the calendar read as a tall phone-only layout.
 *
 * The wrapper measures itself with a ResizeObserver and applies
 * scale = width / 1000; the inner sheet keeps its exact desktop geometry
 * (fixed 1000px width, A4 aspect), so every device sees the same layout —
 * just smaller on phones.
 */
export function DesktopScaledSheet({ children }: { children: ReactNode }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [height, setHeight] = useState<number | null>(null);
  const innerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const measure = () => {
      const w = wrap.clientWidth;
      const s = Math.min(1, w / 1000);
      setScale(s);
      const inner = innerRef.current;
      if (inner) setHeight(inner.getBoundingClientRect().height * s);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(wrap);
    return () => ro.disconnect();
  }, []);

  return (
    <div ref={wrapRef} className="w-full" style={{ height: height ?? undefined }}>
      <div
        ref={innerRef}
        style={{
          width: 1000,
          transform: `scale(${scale})`,
          transformOrigin: "top left",
        }}
      >
        {children}
      </div>
    </div>
  );
}
