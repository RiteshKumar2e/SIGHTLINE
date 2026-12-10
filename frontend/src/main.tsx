import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import "@fontsource/overpass/latin-400.css";
import "@fontsource/overpass/latin-600.css";
import "@fontsource/overpass/latin-700.css";
import "@fontsource/overpass-mono/latin-400.css";
import "./styles/variables.css";
import "./styles/reset.css";
import "./styles/global.css";
import { App } from "./App";
import "./styles/mobile-monitoring.css"; // after the page sheets they adjust
import "./styles/responsive.css";

if (import.meta.env.PROD && window.location.protocol === "http:") {
  const h = window.location.hostname;
  const isLocal = h === "localhost" || h === "127.0.0.1" || h === "::1" || h.endsWith(".local");
  if (!isLocal) window.location.replace(window.location.href.replace(/^http:/, "https:"));
}

createRoot(document.getElementById("root")!).render(<StrictMode><BrowserRouter><App /></BrowserRouter></StrictMode>);

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => { navigator.serviceWorker.register("/sw.js").catch(() => undefined); }); // the app works without it
}
