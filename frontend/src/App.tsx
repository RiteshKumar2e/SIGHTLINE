import { useCallback, useEffect, useState } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { CookieBanner } from "./components/CookieBanner";
import { Footer } from "./components/Footer";
import { MobileNavigation } from "./components/MobileNavigation";
import { Navbar } from "./components/Navbar";
import { currentDestination } from "./components/navigation";
import { Sidebar } from "./components/Sidebar";
import { Loading } from "./components/Status";
import { ToastProvider } from "./components/Toasts";
import { SystemProvider } from "./hooks/useSystem";
import { About } from "./pages/About";
import { LiveMonitoring } from "./pages/LiveMonitoring";
import { Login, ServerDown } from "./pages/Login";
import { NotFound } from "./pages/NotFound";
import { Overview } from "./pages/Overview";
import { PrivacyPolicy } from "./pages/PrivacyPolicy";
import { Reports } from "./pages/Reports";
import { RiskAnalysis } from "./pages/RiskAnalysis";
import { RoadGeometry } from "./pages/RoadGeometry";
import { SafeSpeed } from "./pages/SafeSpeed";
import { Settings } from "./pages/Settings";
import { Terms } from "./pages/Terms";
import { VideoInspection } from "./pages/VideoInspection";
import { api } from "./services/api";
import { trackPageView } from "./utils/analytics";
import { usePreferences } from "./utils/preferences";

const ROUTE_META: Record<string, { title: string; description: string }> = {
  "/": { title: "SIGHTLINE — Conservative Safe-Speed Estimates", description: "Conservative safe-speed estimates from a single forward-facing road camera." },
  "/live": { title: "Live Monitoring — SIGHTLINE", description: "Real-time safe-speed monitoring from a live camera or test recording." },
  "/inspect": { title: "Video Inspection — SIGHTLINE", description: "Upload or select a road recording to inspect clear-road distance and safe-speed advice." },
  "/safe-speed": { title: "Safe Speed — SIGHTLINE", description: "Stopping-distance curves and safe-speed calculations under IRC 66 and IRC 73." },
  "/risk": { title: "Risk Analysis — SIGHTLINE", description: "Frame-by-frame risk episodes where vehicle speed exceeded safe stopping distance." },
  "/geometry": { title: "Road Geometry — SIGHTLINE", description: "Estimated clear-road distance, horizon position, and bend curvature." },
  "/reports": { title: "Reports — SIGHTLINE", description: "Saved video and live monitoring reports with assumptions, limits, and PDF/CSV exports." },
  "/settings": { title: "Settings — SIGHTLINE", description: "Configure camera calibration, road friction, processing detail, and browser preferences." },
  "/about": { title: "About — SIGHTLINE", description: "Methodology, limitations, datasets, and references for the SIGHTLINE research prototype." },
  "/privacy": { title: "Privacy Policy — SIGHTLINE", description: "How SIGHTLINE processes video, camera frames, cookies, and browser storage locally." },
  "/terms": { title: "Terms & Conditions — SIGHTLINE", description: "Terms of use, safety disclaimers, and MIT licence for SIGHTLINE." },
};

export function App() {
  const [session, setSession] = useState<{ required: boolean; signed_in: boolean } | null>(null);
  const [down, setDown] = useState("");
  const { pathname } = useLocation(), { sidebarCollapsed } = usePreferences();
  const load = useCallback(() => { api.session().then((s) => { setSession(s); setDown(""); }, (e: Error) => setDown(e.message)); }, []);

  useEffect(() => {
    load();
    const out = () => setSession({ required: true, signed_in: false });
    window.addEventListener("sightline:signed-out", out);
    return () => window.removeEventListener("sightline:signed-out", out);
  }, [load]);
  useEffect(() => {
    window.scrollTo(0, 0);
    const here = currentDestination(pathname);
    const key = here?.to ?? (ROUTE_META[pathname] ? pathname : "");
    const meta = ROUTE_META[key] ?? { title: "Page not found — SIGHTLINE", description: "The requested SIGHTLINE page could not be found." };
    document.title = meta.title;
    const desc = document.querySelector('meta[name="description"]');
    if (desc) desc.setAttribute("content", meta.description);
    trackPageView(pathname);
  }, [pathname]);

  if (down) return <ServerDown message={down} onRetry={load} />;
  if (!session) return <main className="l-main"><Loading>Connecting to the backend</Loading></main>;
  if (session.required && !session.signed_in) return <Login onDone={load} />;
  const signOut = session.required ? () => { api.signOut().then(load, load); } : undefined;
  return <ToastProvider><SystemProvider>
    <a className="skip-link" href="#main">Skip to content</a>
    <div className={`l-shell${sidebarCollapsed ? " l-shell--small" : ""}`}>
      <Sidebar />
      <div className="l-work">
      <Navbar onSignOut={signOut} />
      <main className="l-main" id="main" tabIndex={-1}>
        <Routes>
          <Route path="/" element={<Overview />} />
          <Route path="/live" element={<LiveMonitoring />} />
          <Route path="/inspect/:id?" element={<VideoInspection />} />
          <Route path="/safe-speed" element={<SafeSpeed />} />
          <Route path="/risk/:id?" element={<RiskAnalysis />} />
          <Route path="/geometry/:id?" element={<RoadGeometry />} />
          <Route path="/reports/:id?" element={<Reports />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/about" element={<About />} />
          <Route path="/privacy" element={<PrivacyPolicy />} />
          <Route path="/terms" element={<Terms />} />
          <Route path="/index.html" element={<Navigate to="/" replace />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
        <Footer />
      </main>
      </div>
    </div>
    <MobileNavigation onSignOut={signOut} />
    <CookieBanner />
  </SystemProvider></ToastProvider>;
}
