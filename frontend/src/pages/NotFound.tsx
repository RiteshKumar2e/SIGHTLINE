import { Link } from "react-router-dom";
import "../styles/not-found.css";

export function NotFound() {
  return (
    <section className="not-found l-panel" aria-labelledby="not-found-title">
      <p className="not-found__code" aria-hidden="true">404</p>
      <h1 id="not-found-title">Page not found</h1>
      <p className="u-muted">There is no page at this address. Check the URL or return to the SIGHTLINE overview.</p>
      <Link className="button button--primary" to="/">Go to Overview</Link>
    </section>
  );
}
