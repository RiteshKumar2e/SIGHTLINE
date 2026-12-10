import { NavLink } from "react-router-dom";
import "../styles/sidebar.css";
import { setPreferences, usePreferences } from "../utils/preferences";
import { Icon } from "./Icon";
import { DESTINATIONS } from "./navigation";

export function Sidebar() {
  const { sidebarCollapsed: small } = usePreferences();
  return (
    <aside className={`sidebar${small ? " sidebar--small" : ""}`}>
      <nav aria-label="Main">
        <ul className="sidebar__list">
          {DESTINATIONS.map((d) => <li key={d.to} className={["/inspect", "/reports"].includes(d.to) ? "sidebar__gap" : undefined}>
            <NavLink to={d.to} end={d.to === "/"} className="sidebar__link"><Icon name={d.icon} /><span className="sidebar__label">{d.label}</span></NavLink></li>)}
        </ul>
      </nav>
      <button className="sidebar__toggle" aria-expanded={!small} onClick={() => setPreferences({ sidebarCollapsed: !small })}>
        <Icon name={small ? "expand" : "collapse"} /><span className="sidebar__label">{small ? "Expand menu" : "Collapse menu"}</span></button>
    </aside>
  );
}
