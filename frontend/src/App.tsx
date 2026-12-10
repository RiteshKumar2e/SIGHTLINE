import { useCallback, useEffect, useState } from "react";
import { Link, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { MobileNavigation } from "./components/MobileNavigation";
import { Navbar } from "./components/Navbar";
import { currentDestination } from "./components/navigation";
import { Sidebar } from "./components/Sidebar";
import { Empty, Loading } from "./components/Status";
import { ToastProvider } from "./components/Toasts";
import { SystemProvider } from "./hooks/useSystem";
import { About } from "./pages/About";
import { LiveMonitoring } from "./pages/LiveMonitoring";
import { Login, ServerDown } from "./pages/Login";
import { Overview } from "./pages/Overview";
import { Reports } from "./pages/Reports";
import { RiskAnalysis } from "./pages/RiskAnalysis";
import { RoadGeometry } from "./pages/RoadGeometry";
import { SafeSpeed } from "./pages/SafeSpeed";
import { Settings } from "./pages/Settings";
import { VideoInspection } from "./pages/VideoInspection";
import { api } from "./services/api";
import { usePreferences } from "./utils/preferences";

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
    document.title = here && here.to !== "/" ? `${here.label}, SIGHTLINE` : "SIGHTLINE";
  }, [pathname]);

  if (down) return <ServerDown message={down} onRetry={load} />;
  if (!session) return <main className="l-main"><Loading>Connecting to the backend</Loading></main>;
  if (session.required && !session.signed_in) return <Login onDone={load} />;
  const signOut = session.required ? () => { api.signOut().then(load, load); } : undefined;
  return <ToastProvider><SystemProvider>
    <a className="skip-link" href="#main">Skip to content</a>
    <Navbar onSignOut={signOut} />
    <div className={`l-shell${sidebarCollapsed ? " l-shell--small" : ""}`}>
      <Sidebar />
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
          <Route path="/index.html" element={<Navigate to="/" replace />} />
          <Route path="*" element={<Empty title="Page not found" action={<Link className="button" to="/">Go to the overview</Link>}><p>There is no page at this address.</p></Empty>} />
        </Routes>
      </main>
    </div>
    <MobileNavigation onSignOut={signOut} />
  </SystemProvider></ToastProvider>;
}
