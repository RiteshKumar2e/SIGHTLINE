import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ConfirmDialog } from "../components/Dialog";
import { EventLog } from "../components/EventLog";
import { ExportLinks } from "../components/ExportLinks";
import { Icon } from "../components/Icon";
import { Notice } from "../components/Notice";
import { PageHeader } from "../components/PageHeader";
import { Reading, Readings } from "../components/Readings";
import { RiskMark } from "../components/RiskMark";
import { Empty, Loading, Pagination } from "../components/Status";
import { useToast } from "../components/Toasts";
import { useAnalysis } from "../hooks/useAnalysis";
import { useLoad } from "../hooks/useLoad";
import { api } from "../services/api";
import "../styles/reports.css";
import type { Analysis, OutputState, Risk } from "../types";
import { advice, ANALYSIS_STATE, isBusy, MISSING, num, RISK, SPEED_SOURCE, STATE, when } from "../utils/format";

const SIZE = 12;
const ORDER: Risk[] = ["critical", "high", "moderate", "low", "insufficient"];

export function Reports() {
  const { id } = useParams();
  return id ? <Report key={id} id={id} /> : <List />;
}

function DeleteDialog({ target, onClose, onDone }: { target: Analysis | null; onClose: () => void; onDone: () => void }) {
  const toast = useToast(), [busy, setBusy] = useState(false);
  const remove = async () => {
    if (!target) return;
    setBusy(true);
    try { await api.remove(target.id); toast({ title: "Session deleted" }); onDone(); } catch (e) { toast({ title: "The session was not deleted", detail: (e as Error).message, kind: "warn" }); }
    setBusy(false);
    onClose();
  };
  return <ConfirmDialog open={!!target} danger busy={busy} title="Delete this session?" action="Delete permanently" onClose={onClose} onConfirm={() => void remove()}
    text={<>The results, frames and reports of <strong>{target?.name}</strong> will be removed from the server. This cannot be undone.</>} />;
}

function List() {
  const list = useLoad(api.analyses);
  const [find, setFind] = useState(""), [status, setStatus] = useState("all"), [kind, setKind] = useState("all"), [page, setPage] = useState(0);
  const [target, setTarget] = useState<Analysis | null>(null);
  const shown = useMemo(() => (list.data ?? []).filter((a) => a.name.toLowerCase().includes(find.trim().toLowerCase())
    && (status === "all" || (status === "busy" ? isBusy(a) : a.status === status)) && (kind === "all" || (kind === "live") === !!a.request.live)), [list.data, find, status, kind]);
  const at = Math.min(page, Math.max(Math.ceil(shown.length / SIZE) - 1, 0));
  const change = (f: () => void) => { f(); setPage(0); };
  return <>
    <PageHeader title="Reports" intro="Every analysed recording and monitoring session, with its results, assumptions and limits." />
    {list.error && <Notice bad title="Reports could not be loaded"><p>{list.error}</p></Notice>}
    {!list.data && !list.error && <Loading />}
    {list.data && !list.data.length && <Empty title="No reports yet" action={<Link className="button button--primary" to="/inspect">Analyse a video</Link>}><p>A report is created for each analysed video and each monitoring session, unless session history is switched off in Settings.</p></Empty>}
    {!!list.data?.length && <section className="reports__sheet" aria-label="Sessions">
      <div className="reports__filters">
        <div className="reports__search"><label htmlFor="find" className="field__label">Search by name</label><input id="find" type="search" value={find} onChange={(e) => change(() => setFind(e.target.value))} /></div>
        <div><label htmlFor="status" className="field__label">Status</label><select id="status" value={status} onChange={(e) => change(() => setStatus(e.target.value))}>
          <option value="all">All</option><option value="done">Complete</option><option value="busy">In progress</option><option value="failed">Failed</option><option value="cancelled">Cancelled</option></select></div>
        <div><label htmlFor="kind" className="field__label">Source</label><select id="kind" value={kind} onChange={(e) => change(() => setKind(e.target.value))}>
          <option value="all">All</option><option value="video">Video</option><option value="live">Live session</option></select></div>
        <p className="reports__total">{shown.length === list.data.length ? `${shown.length} ${shown.length === 1 ? "session" : "sessions"}` : `${shown.length} of ${list.data.length} sessions`}</p>
      </div>
      {shown.length ? <div className="l-scroll"><table className="reports__table">
        <thead><tr><th>Session</th><th>Started</th><th>Source</th><th>Status</th><th>Highest risk</th><th className="u-num">Frames</th><th className="u-num">Median advice, km/h</th><th><span className="u-hidden">Actions</span></th></tr></thead>
        <tbody>{shown.slice(at * SIZE, (at + 1) * SIZE).map((a) => { const risk = ORDER.find((r) => a.summary?.risk_counts[r]); return <tr key={a.id}>
          <td><Link to={`/reports/${a.id}`}>{a.name}</Link></td><td className="reports__when">{when(a.created)}</td><td className="reports__when">{a.request.live ? "Live session" : "Video"}</td>
          <td>{ANALYSIS_STATE[a.status]}{a.error && <p className="reports__note">{a.error}</p>}</td><td>{risk ? <RiskMark risk={risk} /> : MISSING}</td><td className="u-num reports__frames">{a.summary?.frames ?? MISSING}</td><td className="u-num reports__median">{advice(a.summary?.median_recommended_kmh)}</td>
          <td className="reports__last"><div className="reports__actions">{!isBusy(a) && <><a className="button" href={api.reportUrl(a.id, "pdf")} download aria-label={`Download PDF report of ${a.name}`}><Icon name="download" size={16} />PDF</a>
            <button className="button--icon" onClick={() => setTarget(a)} aria-label={`Delete ${a.name}`} title="Delete"><Icon name="trash" size={18} /></button></>}</div></td></tr>; })}</tbody></table></div>
        : <Empty title="No session matches" action={<button onClick={() => change(() => { setFind(""); setStatus("all"); setKind("all"); })}>Clear filters</button>} />}
      <div className="reports__pages"><Pagination page={at} size={SIZE} total={shown.length} onChange={setPage} /></div>
    </section>}
    <DeleteDialog target={target} onClose={() => setTarget(null)} onDone={list.reload} />
  </>;
}

function Report({ id }: { id: string }) {
  const go = useNavigate(), { analysis: a, frames, events, error } = useAnalysis(id), cfg = useLoad(api.settings), [ask, setAsk] = useState(false);
  const s = a?.summary, set = a?.request.settings, check = cfg.data?.calibration.check;
  const valid = frames.filter((f) => f.valid), mid = valid.length > 0, top = s && ORDER.find((r) => s.risk_counts[r]);
  return <>
    <PageHeader title={a?.name ?? "Report"} intro={a ? `${a.request.live ? "Monitoring session" : "Analysed video"}, ${when(a.created)}. ${ANALYSIS_STATE[a.status]}.` : undefined}>
      {a && !isBusy(a) && <div className="page-header__actions"><ExportLinks id={id} /><button className="button--danger" onClick={() => setAsk(true)}>Delete</button></div>}
    </PageHeader>
    {error && <Notice bad title="The report could not be loaded"><p>{error} <Link to="/reports">Back to all reports</Link></p></Notice>}
    {!a && !error && <Loading />}
    {a?.error && <Notice bad title="The analysis stopped"><p>{a.error}</p></Notice>}
    {a && isBusy(a) && <Notice><p>This session is still being analysed. <Link to={`/inspect/${id}`}>Follow its progress</Link></p></Notice>}
    {a && s && set && <article className="reports__document">
      <dl className="reports__facts">
        <div><dt>Median advice</dt><dd>{advice(s.median_recommended_kmh)}{s.median_recommended_kmh !== null && <span> km/h</span>}</dd></div>
        <div><dt>Lowest advice</dt><dd>{advice(s.min_recommended_kmh)}{s.min_recommended_kmh !== null && <span> km/h</span>}</dd></div>
        <div><dt>Frames analysed</dt><dd>{num(s.frames)}</dd></div>
        <div><dt>With enough evidence</dt><dd>{num(s.valid_frames)}</dd></div>
        <div><dt>Highest risk</dt><dd className="reports__risk">{top ? <RiskMark risk={top} /> : MISSING}</dd></div>
      </dl>
      <section className="reports__part"><div className="reports__side"><h2>Findings</h2><p>How often each level and each state of the evidence occurred.</p></div>
        <div className="reports__columns"><Readings>
          {ORDER.filter((r) => s.risk_counts[r]).map((r) => <Reading key={r} label={<RiskMark risk={r} />} value={`${s.risk_counts[r]} frames`} from={RISK[r].rule} />)}</Readings>
          <Readings>{(Object.keys(STATE) as OutputState[]).filter((k) => s.state_counts[k]).map((k) => <Reading key={k} label={STATE[k]} value={`${s.state_counts[k]} frames`} />)}
          <Reading label="Median clear road credited" kind="derived" value={s.median_lower_distance_m === null ? MISSING : `${num(s.median_lower_distance_m)} m`} from="After the uncertainty margin" /></Readings></div></section>
      <section className="reports__part"><div className="reports__side"><h2>Risk events</h2><p><Link to={`/risk/${id}`}>Open in Risk Analysis</Link></p></div><EventLog events={events} limit={12} /></section>
      <section className="reports__part"><div className="reports__side"><h2>Inputs and assumptions</h2><p>What the speeds rest on. Only values marked as measured were measured.</p></div>
        <div className="reports__columns"><Readings>
          <Reading label="Speed input" value={SPEED_SOURCE[a.request.speed_source]} from={a.request.simulated_speed_kmh !== null ? `${num(a.request.simulated_speed_kmh)} km/h, typed in` : undefined} />
          <Reading label="Lens height, field of view" kind={set.camera_calibrated ? "measured" : "assumed"} value={`${set.camera_height_m} m, ${set.hfov_deg}°`} /></Readings>
          <Readings><Reading label="Reaction time" kind="assumed" value={`${set.reaction_time_s} s`} />
          <Reading label="Friction" kind="assumed" value={set.friction === "custom" ? num(Number(set.custom_mu), 2) : cfg.data?.friction.find((f) => f.key === set.friction)?.label ?? String(set.friction)} /></Readings></div></section>
      <section className="reports__part"><div className="reports__side"><h2>Processing</h2><p>On the processor of the machine that ran the analysis.</p></div>
        <div className="reports__columns"><Readings>
          <Reading label="Median time per frame" kind="measured" value={s.median_ms === null ? MISSING : `${num(s.median_ms)} ms`} />
          <Reading label={a.request.live ? "Frames analysed per second" : "Frames per second requested"} value={num(a.request.rate_hz, 1)} />
          <Reading label="Readings kept" value={num(frames.length)} from={a.request.live && !a.request.pictures ? "One every 5 s. No pictures." : undefined} /></Readings>
          <Readings><Reading label="Networks" value={set.detail === "fast" ? "Fast" : "Full"} from={set.detail === "fast" ? "Smaller networks, one look at the road" : "Two looks at the road, with a close-up of its far end"} />
          {a.models.map((m) => <Reading key={m.key} label={m.file} value={m.sha256.slice(0, 12)} from="Model version, first digits of its SHA-256" />)}</Readings></div></section>
      <section className="reports__part"><div className="reports__side"><h2>Limitations</h2></div><ul className="reports__limits">
          <li>Every distance comes from one camera on a flat-road assumption. {mid ? "Nothing here is a surveyed or measured distance." : "No frame in this session had enough evidence."}</li>
          {check && <li>The uncertainty margin was meant to hold in {num(check.target * 100)} % of frames. On recordings it had not seen it held in {num(check.held * 100)} %, so it is not a guarantee.</li>}
          {set.detail === "fast" && <li>The fast networks have not been checked against reference distances.</li>}
          {!set.camera_calibrated && <li>Camera height and field of view were not measured for this recording.</li>}
          <li>Friction is an assumption. Potholes, debris and unfamiliar obstacles may be missed.</li></ul></section>
    </article>}
    <DeleteDialog target={ask ? a : null} onClose={() => setAsk(false)} onDone={() => go("/reports")} />
  </>;
}
