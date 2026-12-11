import { Link } from "react-router-dom";
import { PageHeader } from "../components/PageHeader";
import "../styles/terms.css";

export function Terms() {
  return <>
    <PageHeader title="Terms & Conditions" intro="Conditions for using the SIGHTLINE research prototype." />
    <article className="terms__document">

    <section className="terms__part">
      <h2>Research prototype — not for active driving</h2>
      <div className="terms__prose">
        <p>SIGHTLINE provides experimental safe-speed estimates derived from a single camera. It is not a certified driver-assistance system, does not steer or brake, and must not be relied upon while operating a vehicle.</p>
        <p>Always obey posted speed limits, road signs, and traffic laws. The driver remains solely responsible for vehicle control and safety.</p>
      </div>
    </section>

    <section className="terms__part">
      <h2>Limitations &amp; accuracy</h2>
      <div className="terms__prose">
        <ul>
          <li>Distance and speed estimates assume flat road geometry and accurate camera calibration.</li>
          <li>Road surface friction is user-selected and cannot be measured from video frames.</li>
          <li>Potholes, debris, oncoming traffic, and unlit hazards may not be detected.</li>
        </ul>
        <p>See the <Link to="/about">About</Link> page for full methodology and validation metrics.</p>
      </div>
    </section>

    <section className="terms__part">
      <h2>Acceptable use &amp; licence</h2>
      <div className="terms__prose">
        <p>SIGHTLINE is provided under the MIT Licence &ldquo;as is&rdquo;, without warranty of any kind. You are responsible for ensuring you have the right to record and process any road footage uploaded to your server.</p>
        <p>Questions or feedback? Email <a href="mailto:contact@sightline-road.org">contact@sightline-road.org</a>.</p>
      </div>
    </section>
    </article>
  </>;
}
