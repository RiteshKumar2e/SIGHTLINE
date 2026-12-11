import { Link, useLocation } from "react-router-dom";
import "../styles/navbar.css";
import { useSystem } from "../hooks/useSystem";
import { currentDestination } from "./navigation";
import { SightlineLogo } from "./SightlineLogo";
import { Status, type StatusKind } from "./Status";

export function useBackendStatus(): { kind: StatusKind; text: string } {
  const { link, status } = useSystem();
  if (link === "connecting") return { kind: "wait", text: "Connecting" };
  if (link === "lost") return { kind: "bad", text: "Backend not connected" };
  if (status?.backend === "error") return { kind: "bad", text: "Models not available" };
  if (status?.backend === "loading") return { kind: "wait", text: "Models loading" };
  return { kind: "good", text: "Backend connected" };
}

export function useDatabaseStatus(): { kind: StatusKind; text: string } {
  const state = useSystem().status?.database.state;
  if (!state) return { kind: "off", text: "Unknown" };
  return { connected: { kind: "good" as const, text: "Connected" }, connecting: { kind: "wait" as const, text: "Connecting" },
    unavailable: { kind: "bad" as const, text: "Unavailable" }, "not configured": { kind: "bad" as const, text: "Not configured" } }[state];
}

/** One line about the running session, so it is visible from every page. */
export function useMonitoringStatus(): { kind: StatusKind; text: string } {
  const { status: y } = useSystem(), l = y?.live;
  if (!y) return { kind: "off", text: "Unknown" };
  if (!l) return { kind: "off", text: "Stopped" };
  return l.paused ? { kind: "wait", text: "Paused" } : { kind: "good", text: l.source === "recording" ? "Test running" : "Running" };
}

export function Navbar({ onSignOut }: { onSignOut?: () => void }) {
  const { pathname } = useLocation(), here = currentDestination(pathname), backend = useBackendStatus(), database = useDatabaseStatus(), live = useMonitoringStatus();
  const deeper = here && here.to !== "/" && pathname !== here.to, connected = useSystem().link === "connected";
  return (
    <header className="navbar">
      <Link to="/" className="navbar__home" aria-label="SIGHTLINE, overview"><SightlineLogo variant="dark" /></Link>
      <nav className="navbar__crumbs" aria-label="Breadcrumb">
        {here && <><span className="navbar__group">{here.group}</span><span className="navbar__slash" aria-hidden="true">/</span></>}
        {deeper ? <><Link to={here.to}>{here.label}</Link><span className="navbar__slash" aria-hidden="true">/</span><span className="navbar__page" aria-current="page">Session</span></>
          : <span className="navbar__page" aria-current="page">{here?.label ?? "Information"}</span>}
      </nav>
      <div className="navbar__end">
        {connected && <span className="navbar__state navbar__state--wide"><span className="navbar__key">Monitoring</span><Status kind={live.kind}>{live.text}</Status></span>}
        {connected && <span className="navbar__state navbar__state--wide"><span className="navbar__key">Database</span><Status kind={database.kind}>{database.text}</Status></span>}
        <span className="navbar__state"><Status kind={backend.kind}>{backend.text}</Status></span>
        {onSignOut && <button className="button--quiet navbar__out" onClick={onSignOut}>Sign out</button>}
      </div>
    </header>
  );
}
