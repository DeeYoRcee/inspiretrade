// P182 — rings render entry: the SHIPPED RingArt component + catalog defs.
import { createRoot } from "react-dom/client";
import { RingArt } from "../client/src/components/profile/RingArt";
import { getFrame } from "@shared/frames";

const IDS = ["ring-neon-pulse", "ring-crystal-bloom", "ring-sapphire-crown", "ring-emperor-gold", "ring-ceo-signet"];

function App() {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 26, padding: 30, background: "linear-gradient(135deg,#050508,#0a0f1e)" }}>
      {IDS.map((id) => {
        const def = getFrame(id);
        if (!def) return null;
        return (
          <div key={id} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8, width: 190 }}>
            <RingArt def={def}>
              <div style={{
                width: 110, height: 110, borderRadius: "50%", background: "#141a2a",
                display: "flex", alignItems: "center", justifyContent: "center",
                color: "#94a3b8", fontSize: 42,
              }}>◆</div>
            </RingArt>
            <div style={{ color: "#7dd3fc", fontSize: 11, fontFamily: "monospace" }}>{def.id}</div>
          </div>
        );
      })}
    </div>
  );
}

(window as unknown as { __probe: unknown }).__probe = IDS.map((id) => {
  try { const d = getFrame(id); return d ? d.id + "/kind=" + (d.kind ?? "frame") : "NULL"; }
  catch (e) { return "ERR:" + String(e); }
});

const el = document.getElementById("root")!;
createRoot(el).render(<App />);
