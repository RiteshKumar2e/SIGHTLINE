import { Link, NavLink } from "react-router-dom";
import "../styles/sidebar.css";
import { setPreferences, usePreferences } from "../utils/preferences";
import { Icon } from "./Icon";
import { DESTINATIONS, GROUPS } from "./navigation";
import { SightlineLogo } from "./SightlineLogo";
import { SightlineSymbol } from "./SightlineSymbol";

export function Sidebar() {
  const { sidebarCollapsed: small } = usePreferences();
  return (
    <aside className={`sidebar${small ? " sidebar--small" : ""}`}>
      <Link to="/" className="sidebar__home" aria-label="SIGHTLINE, overview">{small ? <SightlineSymbol variant="dark" /> : <SightlineLogo variant="dark" />}</Link>
      <nav aria-label="Main" className="sidebar__nav">
        {GROUPS.map((g) => <div key={g} className="sidebar__group">
          <p className="sidebar__heading" id={`nav-${g}`}>{g}</p>
          <ul className="sidebar__list" aria-labelledby={`nav-${g}`}>{DESTINATIONS.filter((d) => d.group === g).map((d) => <li key={d.to}>
            <NavLink to={d.to} end={d.to === "/"} className="sidebar__link"><Icon name={d.icon} /><span className="sidebar__label">{d.label}</span></NavLink></li>)}</ul></div>)}
      </nav>
      <button className="sidebar__toggle" aria-expanded={!small} onClick={() => setPreferences({ sidebarCollapsed: !small })}>
        <Icon name={small ? "expand" : "collapse"} /><span className="sidebar__label">{small ? "Expand menu" : "Collapse menu"}</span></button>
    </aside>
  );
}
