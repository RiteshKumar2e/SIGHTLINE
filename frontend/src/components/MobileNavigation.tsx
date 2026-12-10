import { useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import "../styles/mobile-navigation.css";
import { Sheet } from "./Dialog";
import { Icon } from "./Icon";
import { currentDestination, DESTINATIONS } from "./navigation";

const SHORT: Record<string, string> = { "/live": "Live", "/risk": "Risk" };

export function MobileNavigation({ onSignOut }: { onSignOut?: () => void }) {
  const [open, setOpen] = useState(false), here = currentDestination(useLocation().pathname);
  return <>
    <nav className="mobile-nav" aria-label="Main">
      <div className="mobile-nav__list">
        {DESTINATIONS.filter((d) => d.phone).map((d) =>
          <NavLink key={d.to} to={d.to} end={d.to === "/"} className="mobile-nav__item"><Icon name={d.icon} /><span>{SHORT[d.to] ?? d.label}</span></NavLink>)}
        <button className="mobile-nav__item" aria-expanded={open || (!!here && !here.phone)} aria-haspopup="dialog" onClick={() => setOpen(true)}><Icon name="more" /><span>More</span></button>
      </div>
    </nav>
    <Sheet open={open} title="More" onClose={() => setOpen(false)}>
      <ul className="mobile-nav__more">
        {DESTINATIONS.filter((d) => !d.phone).map((d) => <li key={d.to}>
          <NavLink to={d.to} className="mobile-nav__link" onClick={() => setOpen(false)}><Icon name={d.icon} />{d.label}</NavLink></li>)}
        <li><NavLink to="/privacy" className="mobile-nav__link" onClick={() => setOpen(false)}>Privacy Policy</NavLink></li>
        <li><NavLink to="/terms" className="mobile-nav__link" onClick={() => setOpen(false)}>Terms &amp; Conditions</NavLink></li>
      </ul>
      {onSignOut && <button className="button--plain" onClick={onSignOut}>Sign out</button>}
    </Sheet>
  </>;
}
