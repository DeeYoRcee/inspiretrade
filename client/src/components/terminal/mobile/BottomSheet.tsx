/**
 * BottomSheet — Phase 94: the mobile terminal's bottom sheet primitive.
 *
 * Used ONLY by the mobile terminal shell (MobileTerminalShell); the desktop
 * layout never renders it. Design notes:
 *
 * · z-index 45: ABOVE all page content, BELOW the site's Radix dialogs
 *   (ui/dialog, ui/alert-dialog use z-50) so order confirmations, the
 *   instrument explorer and account dialogs always stack on top of an open
 *   sheet — trading safety must never be covered. The site's bottom tab bar
 *   (z-60) is hidden on the /terminal route (MobileTabBar), so it cannot
 *   fight with sheets; this mirrors how the rest of the app stacks dialogs
 *   (z-50) under the sticky navbar.
 * · Fixed overlay portalled to document.body — the sheet is NOT inside the
 *   page flow, so the chart behind it never reflows or scrolls.
 * · NO nested-scroll conflicts: the only scrollable surface is the sheet
 *   body (`overflow-y-auto` + `overscroll-contain`), and while the sheet is
 *   open the app shell's main scroller (`.app-shell-main`, the only page
 *   scroller on phones per P83) is locked, with a body fallback for contexts
 *   outside the shell.
 * · Drag-to-close on the grab header (pointer events, pointer capture);
 *   a flick >48px within 220ms or a drag >110px closes, otherwise the sheet
 *   springs back. Drag transforms are applied via ref (no setState per
 *   pointermove) so the sheet content and the chart never re-render during
 *   the gesture.
 * · All interactive chrome (close button, grab area) has 44px+ touch targets.
 */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

export interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  /** extra classes for the scrollable body — e.g. a fixed height for panels with internal scroll */
  bodyClassName?: string;
  /** optional pinned footer (below the scrollable body) */
  footer?: React.ReactNode;
}

export function BottomSheet({ open, onClose, title, children, bodyClassName, footer }: BottomSheetProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ id: number; startY: number; dy: number; t0: number } | null>(null);
  const [dragging, setDragging] = useState(false);

  // latest-close ref: keeps the lock effect dependent only on `open`
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // PHASE 94 — scroll lock + Escape. While a sheet is open the page behind
  // it must not scroll (the sheet body is the only scroller). The app shell's
  // `.app-shell-main` is the ONLY scrolling surface on phones (P83), so lock
  // that; fall back to <body> for contexts outside the shell.
  useEffect(() => {
    if (!open) return;
    const scroller = (document.querySelector(".app-shell-main") as HTMLElement | null) ?? document.body;
    const prevOverflow = scroller.style.overflow;
    const prevOverscroll = scroller.style.overscrollBehavior;
    scroller.style.overflow = "hidden";
    scroller.style.overscrollBehavior = "contain";
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onCloseRef.current(); };
    window.addEventListener("keydown", onKey);
    return () => {
      scroller.style.overflow = prevOverflow;
      scroller.style.overscrollBehavior = prevOverscroll;
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!open) return null;

  // ---- drag-to-close (ref-driven transforms — zero re-renders per move) ----
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    dragRef.current = { id: e.pointerId, startY: e.clientY, dy: 0, t0: performance.now() };
    setDragging(true);
    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d || e.pointerId !== d.id) return;
    d.dy = Math.max(0, e.clientY - d.startY);
    const el = panelRef.current;
    if (el) {
      el.style.transition = "none";
      el.style.transform = `translateY(${d.dy}px)`;
    }
  };
  const endDrag = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d || e.pointerId !== d.id) return;
    dragRef.current = null;
    setDragging(false);
    const el = panelRef.current;
    const elapsed = performance.now() - d.t0;
    const flick = d.dy > 48 && elapsed < 220;
    if (d.dy > 110 || flick) {
      onCloseRef.current(); // parent unmounts the sheet
      return;
    }
    if (el) {
      el.style.transition = "transform 180ms ease-out";
      el.style.transform = "translateY(0)";
      window.setTimeout(() => { el.style.transition = ""; }, 200);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[45]"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      {/* backdrop — click dismisses; sits BELOW Radix dialogs (z-50) on purpose */}
      <div className="absolute inset-0 bg-black/60" onClick={() => onCloseRef.current()} />

      <div
        ref={panelRef}
        className={cn(
          "absolute inset-x-0 bottom-0 flex max-h-[88dvh] flex-col overflow-hidden rounded-t-2xl border border-border/60 bg-background shadow-2xl",
          // mount animation only — never while dragging (transform is owned by the gesture)
          !dragging && "animate-in fade-in slide-in-from-bottom-4 duration-200",
        )}
        style={{ paddingBottom: "max(env(safe-area-inset-bottom), 0.375rem)" }}
      >
        {/* grab header — 44px+ tall, whole area is the drag surface */}
        <div
          className="flex shrink-0 touch-none select-none items-center gap-1 pb-1 pl-3 pr-1 pt-1.5"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        >
          <div className="flex min-w-0 flex-1 flex-col items-center gap-1.5">
            <span className="h-1 w-10 shrink-0 rounded-full bg-border" />
            <span className="max-w-full truncate text-sm font-semibold text-foreground">{title}</span>
          </div>
          {/* P185 R1 (owner) — the X sits INSIDE the drag surface: without
              stopping the pointerdown the header's setPointerCapture eats the
              click and the X (and thus the sheet) can never close on touch */}
          <button
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => onCloseRef.current()}
            aria-label="Close"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* the ONLY scrollable surface — contained so the drag gesture and the
           page behind never fight over the pan. Horizontal padding comes from
           `bodyClassName` (full-bleed panels pass px-0). */}
        <div className={cn("min-h-0 flex-1 overflow-y-auto overscroll-contain pb-2", bodyClassName)}>
          {children}
        </div>

        {footer && <div className="shrink-0 border-t border-border/60 p-2">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
