import { useState } from "react";
import { Link } from "react-router-dom";
import "../styles/cookie-banner.css";
import { getConsent, setConsent, type ConsentChoice } from "../utils/analytics";

export function CookieBanner() {
  const [choice, setChoice] = useState<ConsentChoice | null>(() => getConsent());
  if (choice) return null;

  const choose = (c: ConsentChoice) => {
    setConsent(c);
    setChoice(c);
  };

  return (
    <aside className="cookie-banner" role="dialog" aria-label="Cookie and storage preferences">
      <p className="cookie-banner__title">Browser storage &amp; privacy</p>
      <p className="cookie-banner__text">
        SIGHTLINE uses essential browser storage for your preferences and optional local analytics. See our{" "}
        <Link to="/privacy">Privacy Policy</Link> and <Link to="/terms">Terms</Link>.
      </p>
      <div className="cookie-banner__actions">
        <button type="button" className="button--primary" onClick={() => choose("all")}>Accept all</button>
        <button type="button" onClick={() => choose("essential")}>Essential only</button>
      </div>
    </aside>
  );
}
