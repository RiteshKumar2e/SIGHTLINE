import { useCallback, useEffect, useState } from "react";
import { Link, Route, Routes, useLocation } from "react-router-dom";
import { Navbar } from "./components/Navbar";
import { Sidebar } from "./components/Sidebar";
import { About } from "./pages/About";
import { LiveAnalysis } from "./pages/LiveAnalysis";
import { Login, ServerDown } from "./pages/Login";
import { Overview } from "./pages/Overview";
import { Reports } from "./pages/Reports";
import { RiskAnalysis } from "./pages/RiskAnalysis";
import { RoadGeometry } from "./pages/RoadGeometry";
import { SafeSpeed } from "./pages/SafeSpeed";
import { Settings } from "./pages/Settings";
import { VideoInspection } from "./pages/VideoInspection";
import { api } from "./services/api";

export function App() {
  const [session, setSession] = useState<{ required: boolean; signed_in: boolean } | null>(null);
  const [down, setDown] = useState("");
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const load = useCallback(() => { api.session().then((s) => { setSession(s); setDown(""); }, (e: Error) => setDown(e.message)); }, []);

  useEffect(() => {
    load();
    const out = () => setSession({ required: true, signed_in: false });
    window.addEventListener("sightline:signed-out", out);
    return () => window.removeEventListener("sightline:signed-out", out);
  }, [load]);
  useEffect(() => { setOpen(false); window.scrollTo(0, 0); }, [pathname]);

  if (down) return <ServerDown message={down} onRetry={load} />;
  if (!session) return null;
  if (session.required && !session.signed_in) return <Login onDone={load} />;
  return <>
    <Navbar open={open} onMenu={() => setOpen(!open)} onSignOut={session.required ? () => { api.signOut().then(load); } : undefined} />
    <div className="l-shell">
      <Sidebar open={open} />
      <main className="l-main">
        <Routes>
          <Route path="/" element={<Overview />} />
          <Route path="/live" element={<LiveAnalysis />} />
          <Route path="/inspect/:id?" element={<VideoInspection />} />
          <Route path="/risk/:id?" element={<RiskAnalysis />} />
          <Route path="/geometry/:id?" element={<RoadGeometry />} />
          <Route path="/safe-speed" element={<SafeSpeed />} />
          <Route path="/reports" element={<Reports />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/about" element={<About />} />
          <Route path="*" element={<div className="l-stack"><h1>Page not found</h1><p><Link to="/">Go to the overview</Link></p></div>} />
        </Routes>
      </main>
    </div>
  </>;
}
