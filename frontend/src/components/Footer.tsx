import { Link } from "react-router-dom";
import "../styles/footer.css";

export function Footer() {
  return (
    <footer className="footer">
      <span>SIGHTLINE research prototype</span>
      <nav className="footer__links" aria-label="Legal and contact">
        <Link to="/about">About</Link>
        <Link to="/privacy">Privacy Policy</Link>
        <Link to="/terms">Terms &amp; Conditions</Link>
        <a href="mailto:contact@sightline-road.org">contact@sightline-road.org</a>
      </nav>
    </footer>
  );
}
