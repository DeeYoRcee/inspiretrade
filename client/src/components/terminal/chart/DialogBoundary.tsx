/**
 * P184 R2 (owner) — the settings/layouts dialogs must NEVER take the whole
 * terminal down with the "reload app" screen. A render error inside a dialog
 * now degrades to a small in-place error card (dismissable) while the rest
 * of the terminal keeps working.
 */
import { Component, type ReactNode } from "react";

interface Props { children: ReactNode; label?: string; onClose?: () => void }
interface State { error: Error | null }

export class DialogBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.warn("[terminal] dialog render error:", error?.message);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="flex flex-col items-center gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-5 text-center text-xs text-red-200">
          <p className="font-semibold">{this.props.label || "This panel"} failed to render</p>
          <p className="max-w-[38ch] leading-relaxed opacity-80">{String(this.state.error?.message || "").slice(0, 160)}</p>
          <div className="mt-1 flex gap-2">
            <button
              onClick={() => this.setState({ error: null })}
              className="rounded-md border border-red-400/50 px-3 py-1 font-semibold transition-colors hover:bg-red-500/20"
            >
              Try again
            </button>
            {this.props.onClose && (
              <button
                onClick={() => { this.setState({ error: null }); this.props.onClose?.(); }}
                className="rounded-md border border-border/60 px-3 py-1 font-semibold text-muted-foreground transition-colors hover:text-foreground"
              >
                Close
              </button>
            )}
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
