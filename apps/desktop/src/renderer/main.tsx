import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ThemeProvider } from "next-themes";
import { App } from "./App";
import { ErrorBoundary } from "./components/ErrorBoundary";
import "./assets/index.css";

const container = document.getElementById("root");
if (!container) {
  throw new Error("Root element #root not found");
}

createRoot(container).render(
  <StrictMode>
    {/* defaultTheme="dark" -- the whole design language (glass surfaces, the
     * liquid-capsule overlay, the sidebar) was built against the dark
     * theme's tokens, and this was never actually wired up before, so every
     * window quietly rendered with :root's light-theme values the whole
     * time. Real toggle either way (see Sidebar's theme switch), just a
     * dark starting point -- not forced, not following the OS setting. */}
    <ThemeProvider attribute="class" defaultTheme="dark" enableSystem={false} storageKey="talkitdown-theme">
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </ThemeProvider>
  </StrictMode>,
);
