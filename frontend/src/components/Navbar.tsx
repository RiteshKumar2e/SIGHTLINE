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

export function Navbar({ onSignOut }: { onSignOut?: () => void }) {
  const { pathname } = useLocation(), here = currentDestination(pathname), backend = useBackendStatus();
  const deeper = here && here.to !== "/" && pathname !== here.to;
  return (
    <header className="navbar">
      <Link to="/" className="navbar__home" aria-label="SIGHTLINE, overview"><SightlineLogo /></Link>
      <nav className="navbar__crumbs" aria-label="Breadcrumb">
        {deeper ? <><Link to={here.to}>{here.label}</Link><span className="navbar__slash" aria-hidden="true">/</span><span className="navbar__page" aria-current="page">Analysis</span></>
          : <span className="navbar__page" aria-current="page">{here?.label ?? "Not found"}</span>}
      </nav>
      <div className="navbar__end">
        <p className="navbar__note">Research prototype. Not for use while driving.</p>
        <Status kind={backend.kind}>{backend.text}</Status>
        {onSignOut && <button className="button--quiet" onClick={onSignOut}>Sign out</button>}
      </div>
    </header>
  );
}
