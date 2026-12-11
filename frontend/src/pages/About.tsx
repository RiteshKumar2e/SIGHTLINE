import type { ReactNode } from "react";
import { PageHeader } from "../components/PageHeader";
import "../styles/about.css";

const REFERENCES: [text: string, href: string][] = [
  ["IRC 66-1976. Recommended practice for sight distance on rural highways. Indian Roads Congress.", "https://law.resource.org/pub/in/bis/irc/translate/irc.gov.in.066.1976.html"],
  ["IRC 73-2023. Geometric design standards for non-urban (rural) roads. Indian Roads Congress.", "https://archive.org/details/irc-73-2023-geometric-design-standards-for-non-urban-rural-roads"],
  ["Hautière et al., 2006. Automatic fog detection and estimation of visibility distance through use of an onboard camera.", "https://doi.org/10.1007/s00138-005-0011-1"],
  ["Gallen et al., 2013. Supporting drivers in keeping safe speed in adverse weather conditions by mitigating the risk level.", "https://doi.org/10.1109/TITS.2013.2262523"],
  ["Stein, Mano and Shashua, 2003. Vision-based ACC with a single camera: bounds on range and range rate accuracy.", "https://doi.org/10.1109/IVS.2003.1212895"],
  ["Lei et al., 2018. Distribution-free predictive inference for regression.", "https://doi.org/10.1080/01621459.2017.1307116"],
  ["Geiger et al., 2012. Are we ready for autonomous driving? The KITTI vision benchmark suite.", "https://doi.org/10.1109/CVPR.2012.6248074"],
];

const PARTS = [["purpose", "Purpose"], ["method", "Method"], ["limitations", "Limitations"], ["data", "Your data"], ["models", "Models and recordings"], ["references", "References"]] as const;

const Part = ({ id, children }: { id: (typeof PARTS)[number][0]; children: ReactNode }) =>
  <section className="about__part" id={id}><h2>{PARTS.find(([k]) => k === id)![1]}</h2><div className="about__prose">{children}</div></section>;

export function About() {
  return <>
    <PageHeader title="About" intro="A research prototype that estimates how fast a driver could go and still stop within the road a camera can see." />

    <div className="about__layout">
    <nav className="about__contents" aria-label="On this page"><ul>{PARTS.map(([id, name]) => <li key={id}><a href={`#${id}`}>{name}</a></li>)}</ul></nav>
    <article className="about__article">
    <dl className="about__result">
      <div><dt>The margin was meant to hold in</dt><dd>90 %</dd></div><div><dt>On unseen recordings it held in</dt><dd>72 %</dd></div>
      <p>The target was missed. 11 recordings were kept back for one final check, 95 % interval 57 to 84 %. Treat every speed as indicative.</p>
    </dl>
    <Part id="purpose">
      <p>On many Indian rural roads a sign gives one speed for every hour and every kind of weather. A sharp bend, a crest, night or fog can leave less clear road than that speed needs. SIGHTLINE estimates the clear road ahead in a camera image, allows for how wrong that estimate may be, and works back to a speed.</p>
      <p>It gives advice to a person. It does not steer or brake, and it does not replace posted limits or the driver's judgement.</p>
    </Part>

    <Part id="method">
      <ol>
        <li>A segmentation network marks drivable road and lane lines. A detector finds vehicles, people and animals.</li>
        <li>The camera's height and horizon turn image rows into distance on a flat road. The distance ends where the vehicle's corridor first leaves visible road, meets an object, or reaches the limit set by fog or headlights.</li>
        <li>A margin learned from recordings with laser-measured distances shortens that figure. The margin acts as a small camera tilt, so a far estimate loses much more than a near one.</li>
        <li>The stopping-distance formula used by the Indian Roads Congress (IRC 66 and IRC 73) is solved for speed using the shortened distance. Bends add a second limit, and the lower one is used.</li>
        <li>Advice drops at once when the view closes and rises slowly when it opens. If perception is unreliable, the last clear distance is used up as the vehicle moves, for three seconds at most. After that no speed is given.</li>
      </ol>
      <p>With reaction time t, friction μ, gradient G and speed v, stopping distance is v × t + v² / (2 × g × (μ + G)).</p>
    </Part>

    <Part id="limitations">
      <ul>
        <li>The uncertainty margin missed its target. It was meant to hold in 90 % of frames. On 11 recordings kept back for a single final check, it held in 72 % (95 % interval 57 to 84 %).</li>
        <li>In the same check, 51 % of unsafe speeds were recognised, and 59 % of safe speeds were flagged wrongly.</li>
        <li>All reference recordings are German, from KITTI. No Indian rural recording with reference distances has been tested. The margin is widened for other cameras by an assumed factor.</li>
        <li>Live monitoring uses smaller, faster networks that have not been checked against reference distances.</li>
        <li>With the margin in place, advice on a clear straight road is low by design, often near 35 km/h.</li>
        <li>Distances assume flat ground. A crest or dip near the vehicle can make them wrong in either direction.</li>
        <li>A wrong lens height or horizon shifts every distance. At 50 m, half a degree of tilt can make the road look 75 m long.</li>
        <li>Friction is an assumption chosen by the user. An image cannot show how slippery a road is.</li>
        <li>Bends under 300 m radius were read at about a third of their true sharpness, so the bend limit should not be relied on.</li>
        <li>Potholes, loose gravel, unlit obstacles and anything the networks were not trained on may be missed.</li>
        <li>The stopping check covers stationary hazards. It does not predict a vehicle or person entering from the side, or oncoming traffic.</li>
      </ul>
    </Part>

    <Part id="data">
      <p>Video is processed on the machine running the backend. No footage, position or usage data is sent to another service. Session names, readings, events and settings are saved in the Turso cloud database that the server owner configured. Page-view counts are kept in your own browser, and only if you accept them. Models are downloaded once, then used offline.</p>
      <p>Uploaded videos are deleted after 24 hours unless the server owner changes that period. Results stay in the database, and analysed pictures in a folder on the server, until the session is deleted on the Reports page. Live camera frames are analysed in memory. A live session leaves a summary, its events and a reading every five seconds, which can be switched off in Settings, and pictures only when recording is on.</p>
      <p>Dashcam footage can show faces and number plates. SIGHTLINE does not read or blur them, so check before sharing a report.</p>
    </Part>

    <Part id="models">
      <p>Road and lane marking: YOLOP, MIT licence, trained on BDD100K. Objects: YOLOX-tiny, and YOLOX-nano for live monitoring, Apache 2.0, trained on COCO. All networks run on the CPU through ONNX Runtime. Optional depth cross-check: Depth Anything V2 Small, Apache 2.0. Credits for each sample recording appear next to it on the Video Inspection page.</p>
    </Part>

    <Part id="references">
      <ol>{REFERENCES.map(([text, href]) => <li key={href}><a href={href} target="_blank" rel="noreferrer">{text}</a></li>)}</ol>
      <p>The full literature review and prior-art comparison are in the project's research folder.</p>
      <p>Questions or feedback? Contact <a href="mailto:contact@sightline-road.org">contact@sightline-road.org</a>.</p>
    </Part>
    </article></div>
  </>;
}
