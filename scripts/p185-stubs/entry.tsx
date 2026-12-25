// P185 R1 — isolated LevelsPage render (Premium Glass progression rail)
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import "/home/z/my-project/client/src/index.css";
import LevelsPage from "/home/z/my-project/client/src/pages/LevelsPage";
import { LanguageProvider } from "/home/z/my-project/client/src/lib/language-context";

const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
function App() {
  return (
    <LanguageProvider>
    <QueryClientProvider client={qc}>
      <div className="min-h-dvh bg-background text-foreground p-4">
        <LevelsPage />
      </div>
    </QueryClientProvider>
    </LanguageProvider>
  );
}
const el = document.getElementById("root")!;
createRoot(el).render(<App />);
