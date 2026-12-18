// P184 — visual harness: the 3 prestige rings, a prestige frame band and the
// new landing hero scene, rendered in a real browser for visual verification.
import { createRoot } from "react-dom/client";
import { RingArt, isRingDef } from "../client/src/components/profile/RingArt";
import { ProfileFrame } from "../client/src/components/profile/ProfileFrame";
import { MarketScene3D } from "../client/src/components/landing/MarketScene";
import { getFrame } from "@shared/frames";

import { FrameArt } from "../client/src/components/profile/FrameArt";

function App() {
  const ringIds = ["ring-prestige-elite", "ring-prestige-sovereign", "ring-prestige-mythic"];
  return (
    <div style={{ background: "linear-gradient(135deg,#050508,#0a0f1e)", padding: 30, color: "#cbd5e1", fontFamily: "system-ui" }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 30 }}>
        {ringIds.map((id) => {
          const def = getFrame(id)!;
          return (
            <div key={id} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10, width: 200 }}>
              <RingArt def={def}>
                <div style={{
                  width: 104, height: 104, borderRadius: "50%", background: "#141a2a",
                  display: "flex", alignItems: "center", justifyContent: "center", color: "#94a3b8", fontSize: 40,
                }}>◆</div>
              </RingArt>
              <div style={{ color: "#7dd3fc", fontSize: 11, fontFamily: "monospace" }}>{def.name}</div>
            </div>
          );
        })}
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10, width: 320 }}>
          <ProfileFrame variant="card" frame="frame-prestige-mythic">
            <div style={{ height: 64, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(20,26,42,0.8)", letterSpacing: "0.3em", fontSize: 10, color: "#94a3b8" }}>PREVIEW</div>
          </ProfileFrame>
          <div style={{ color: "#7dd3fc", fontSize: 11, fontFamily: "monospace" }}>frame-prestige-mythic</div>
        </div>
      </div>
      <h2 style={{ margin: "34px 0 14px", fontSize: 14, color: "#e2e8f0" }}>P184 R2 ornamental frames (FrameArt):</h2>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 30 }}>
        {["rookie", "apex", "expert", "vip", "trader-year"].map((id) => {
          const def = getFrame(id)!;
          return (
            <div key={id} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10, width: 190 }}>
              <FrameArt def={def}>
                <div style={{
                  width: 104, height: 104, borderRadius: "50%", background: "#141a2a",
                  display: "flex", alignItems: "center", justifyContent: "center", color: "#94a3b8", fontSize: 40,
                }}>◆</div>
              </FrameArt>
              <div style={{ color: "#7dd3fc", fontSize: 11, fontFamily: "monospace" }}>{def.name}</div>
            </div>
          );
        })}
      </div>
      <h2 style={{ margin: "34px 0 14px", fontSize: 14, color: "#e2e8f0" }}>Landing hero scene (MarketScene3D):</h2>
      <MarketScene3D reduced />
    </div>
  );
}

const el = document.getElementById("root");
if (el) createRoot(el).render(<App />);
