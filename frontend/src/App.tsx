import { useEffect, useState } from "react";
import { NavLink, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { api } from "./services/api";
import { currentId } from "./features/current";
import { About } from "./pages/About";
import { Geometry } from "./pages/Geometry";
import { Inspect } from "./pages/Inspect";
import { Live } from "./pages/Live";
import { Login } from "./pages/Login";
import { Overview } from "./pages/Overview";
import { Reports } from "./pages/Reports";
import { RiskPage } from "./pages/RiskPage";
import { SafeSpeedPage } from "./pages/SafeSpeedPage";
import { SettingsPage } from "./pages/SettingsPage";

type Session = { required: boolean; signed_in: boolean };

export function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [down, setDown] = useState("");
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const go = useNavigate();
  const load = () => api.session().then((s) => { setSession(s); setDown(""); }, (e: Error) => setDown(e.message));

  useEffect(() => {
    load();
    const out = () => setSession({ required: true, signed_in: false });
    window.addEventListener("sightline:signed-out", out);
    return () => window.removeEventListener("sightline:signed-out", out);
  }, []);
  useEffect(() => { setOpen(false); window.scrollTo(0, 0); }, [pathname]);

  if (down) return <div className="login"><div><img src="/brand/logo.svg" alt="SIGHTLINE" /><p className="error">{down}</p>
    <p style={{ margin: "14px 0" }}><code>uvicorn app.main:app --app-dir backend</code></p><button onClick={load}>Try again</button></div></div>;
  if (!session) return null;
  if (session.required && !session.signed_in) return <Login onDone={load} />;

  const id = currentId();
  const at = (p: string) => (id ? `${p}/${id}` : p);
  return (
    <div className="shell">
      <div className={`side${open ? " open" : ""}`}>
        <NavLink to="/" className="brand"><img src="/brand/logo.svg" alt="SIGHTLINE, overview" width="168" height="32" /></NavLink>
        <button className="menu" aria-expanded={open} onClick={() => setOpen(!open)}>Menu</button>
        <nav aria-label="Main">
          <NavLink to="/" end>Overview</NavLink>
          <NavLink to="/live">Live analysis</NavLink>
          <div className="gap" />
          <NavLink to={at("/inspect")}>Video inspection</NavLink>
          <NavLink to={at("/risk")}>Risk analysis</NavLink>
          <NavLink to={at("/geometry")}>Road geometry</NavLink>
          <NavLink to="/safe-speed">Safe speed</NavLink>
          <NavLink to="/reports">Reports</NavLink>
          <div className="gap" />
          <NavLink to="/settings">Settings</NavLink>
          <NavLink to="/about">About</NavLink>
        </nav>
        <div className="foot">
          <p>Research prototype. Not for use while driving.</p>
          {session.required && <button className="plain" style={{ marginLeft: -8 }} onClick={() => api.signOut().then(() => { go("/"); load(); })}>Sign out</button>}
        </div>
      </div>
      <main>
        <Routes>
          <Route path="/" element={<Overview />} />
          <Route path="/live" element={<Live />} />
          <Route path="/inspect/:id?" element={<Inspect />} />
          <Route path="/risk/:id?" element={<RiskPage />} />
          <Route path="/geometry/:id?" element={<Geometry />} />
          <Route path="/safe-speed" element={<SafeSpeedPage />} />
          <Route path="/reports" element={<Reports />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/about" element={<About />} />
          <Route path="*" element={<><h1>Page not found</h1><p style={{ marginTop: 10 }}><NavLink to="/">Go to the overview</NavLink></p></>} />
        </Routes>
      </main>
    </div>
  );
}
