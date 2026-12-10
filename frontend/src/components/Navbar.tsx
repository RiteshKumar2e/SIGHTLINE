import { Link } from "react-router-dom";
import "../styles/navbar.css";
import { SightlineLogo } from "./SightlineLogo";

export function Navbar({ open, onMenu, onSignOut }: { open: boolean; onMenu: () => void; onSignOut?: () => void }) {
  return (
    <header className="navbar">
      <Link to="/" className="navbar__home" aria-label="SIGHTLINE, overview"><SightlineLogo variant="dark" /></Link>
      <p className="navbar__note">Research prototype. Not for use while driving.</p>
      {onSignOut && <button className="navbar__button" onClick={onSignOut}>Sign out</button>}
      <button className="navbar__button navbar__menu" aria-expanded={open} aria-controls="sidebar" onClick={onMenu}>Menu</button>
    </header>
  );
}
