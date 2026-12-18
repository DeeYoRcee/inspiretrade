// P184 — isolated InstrumentSettingsPanel render test (crash hunt)
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { InstrumentSettingsPanel } from "/home/z/my-project/client/src/components/terminal/InstrumentSettingsPanel";

const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

function App() {
  return (
    <QueryClientProvider client={qc}>
      <div style={{ background: "#0b1220", minHeight: "100vh", padding: 20 }}>
        <InstrumentSettingsPanel symbol="XAUUSD" open onClose={() => {}} />
      </div>
    </QueryClientProvider>
  );
}
const el = document.getElementById("root")!;
createRoot(el).render(<App />);
