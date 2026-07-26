import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { OverlayApp } from "./overlay/OverlayApp";
import "./assets/index.css";

const container = document.getElementById("root");
if (!container) {
  throw new Error("Root element #root not found");
}

createRoot(container).render(
  <StrictMode>
    <OverlayApp />
  </StrictMode>,
);
