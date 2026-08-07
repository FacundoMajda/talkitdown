import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ThemeProvider } from "next-themes";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { OverlayApp } from "./overlay/OverlayApp";
import "./assets/index.css";

const container = document.getElementById("root");
if (!container) {
  throw new Error("Root element #root not found");
}

createRoot(container).render(
  <StrictMode>
    {/* Same storageKey as main.tsx -- both windows are the same Electron
     * app/origin, so they share one localStorage and the same persisted
     * theme choice; the overlay just follows whatever the main window's
     * toggle last set, no toggle of its own on this tiny window. */}
    <ThemeProvider attribute="class" defaultTheme="dark" enableSystem={false} storageKey="talkitdown-theme">
      <ErrorBoundary>
        <OverlayApp />
      </ErrorBoundary>
    </ThemeProvider>
  </StrictMode>,
);
