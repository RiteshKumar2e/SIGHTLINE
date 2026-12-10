import { NavLink } from "react-router-dom";
import "../styles/sidebar.css";
import { currentId } from "../utils/current";
import { SightlineSymbol } from "./SightlineSymbol";

export function Sidebar({ open }: { open: boolean }) {
  const id = currentId();
  const at = (path: string) => (id ? `${path}/${id}` : path);
  const groups: [string, string][][] = [
    [["/", "Overview"], ["/live", "Live analysis"]],
    [[at("/inspect"), "Video inspection"], [at("/risk"), "Risk analysis"], [at("/geometry"), "Road geometry"], ["/safe-speed", "Safe speed"], ["/reports", "Reports"]],
    [["/settings", "Settings"], ["/about", "About"]],
  ];
  return (
    <aside id="sidebar" className={`sidebar${open ? " sidebar--open" : ""}`}>
      <nav aria-label="Main">
        {groups.map((g, i) => <div className="sidebar__group" key={i}>
          {g.map(([to, label]) => <NavLink key={label} to={to} end={to === "/"} className="sidebar__link">{label}</NavLink>)}</div>)}
      </nav>
      <div className="sidebar__foot"><SightlineSymbol size="small" /><p>One camera, declared assumptions, stated limits.</p></div>
    </aside>
  );
}
