import { Link } from "react-router-dom";
import { PageHeader } from "../components/PageHeader";
import "../styles/privacy-policy.css";

export function PrivacyPolicy() {
  return <>
    <PageHeader title="Privacy Policy" intro="How SIGHTLINE handles video, camera frames, browser storage, and optional analytics." />
    <article className="privacy-policy__document">

    <section className="privacy-policy__part">
      <h2>Local-first processing</h2>
      <div className="privacy-policy__prose">
        <p>SIGHTLINE is a self-hosted research prototype. Video uploads and live camera frames are processed on the machine running your SIGHTLINE backend server. No road footage is sent to another service. Results without pictures (session names, times, readings, events and settings) are saved in the Turso cloud database that the server owner has set up.</p>
      </div>
    </section>

    <section className="privacy-policy__part">
      <h2>What data is stored</h2>
      <div className="privacy-policy__prose">
        <ul>
          <li><strong>Uploaded videos:</strong> Stored temporarily on the backend server and automatically deleted after 24 hours unless configured otherwise by the server administrator.</li>
          <li><strong>Live camera frames:</strong> Analysed in memory and discarded immediately unless you explicitly enable recording in <Link to="/settings">Settings</Link>. A live session leaves a summary, its events and one reading every five seconds. This history can be switched off in Settings.</li>
          <li><strong>Reports &amp; analysed frames:</strong> Results are kept in the database and pictures in a folder on the server until you delete the session on the <Link to="/reports">Reports</Link> page.</li>
          <li><strong>Browser storage &amp; cookies:</strong> Essential local storage saves your UI preferences (such as frame rate, resolution, and alert settings). When access-key authentication is enabled, an HTTP-only session cookie is used strictly for sign-in.</li>
          <li><strong>Location:</strong> Used only if you choose GPS speed in Live Monitoring. The speed is sent to your server, the position is not.</li>
          <li><strong>Optional analytics:</strong> Disabled by default. Only anonymous page-view counts are recorded locally if you opt in via the cookie &amp; privacy banner.</li>
        </ul>
      </div>
    </section>

    <section className="privacy-policy__part">
      <h2>Faces and number plates</h2>
      <div className="privacy-policy__prose">
        <p>Dashcam and road footage may contain faces, pedestrians, and vehicle number plates. SIGHTLINE does not read or blur them automatically. Review exported reports before sharing them.</p>
      </div>
    </section>

    <section className="privacy-policy__part">
      <h2>Contact</h2>
      <div className="privacy-policy__prose">
        <p>For privacy questions or data removal requests on a shared server, contact the project maintainer at <a href="mailto:contact@sightline-road.org">contact@sightline-road.org</a>.</p>
      </div>
    </section>
    </article>
  </>;
}
