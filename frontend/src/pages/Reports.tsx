import { useState } from "react";
import { Link } from "react-router-dom";
import { Notice } from "../components/Notice";
import { PageHeader } from "../components/PageHeader";
import { useLoad } from "../hooks/useLoad";
import { api } from "../services/api";
import "../styles/reports.css";
import type { Analysis } from "../types";
import { advice, when } from "../utils/format";

const FORMATS = [["html", "Report"], ["csv", "CSV"], ["json", "JSON"]];

export function Reports() {
  const list = useLoad(api.analyses), [ask, setAsk] = useState<string | null>(null), [error, setError] = useState("");
  const remove = async (id: string) => {
    try { await api.remove(id); setAsk(null); setError(""); list.reload(); } catch (e) { setError((e as Error).message); }
  };
  const row = (a: Analysis) => {
    const busy = a.status === "queued" || a.status === "running";
    return <tr key={a.id}>
      <td><Link to={`/inspect/${a.id}`}>{a.name}</Link></td><td>{when(a.created)}</td>
      <td>{a.status}{a.error && <p className="reports__note">{a.error}</p>}</td>
      <td className="u-num">{advice(a.summary?.median_recommended_kmh)}</td>
      <td>{busy ? "When finished" : <span className="l-row">{FORMATS.map(([f, n]) => <a key={f} href={api.reportUrl(a.id, f)} download>{n}</a>)}</span>}</td>
      <td className="reports__delete">{!busy && (ask === a.id
        ? <span className="l-row"><button className="button--danger" onClick={() => remove(a.id)}>Delete permanently</button><button onClick={() => setAsk(null)}>Keep</button></span>
        : <button className="button--plain" onClick={() => setAsk(a.id)} aria-label={`Delete ${a.name}`}>Delete</button>)}</td></tr>;
  };
  const problem = error || list.error;
  return <>
    <PageHeader title="Reports" intro="The printable report carries the highest-risk frame, the speed chart and every assumption used. CSV and JSON hold all frames." />
    {problem && <p className="u-error" role="alert">{problem}</p>}
    {list.data && !list.data.length && <Notice><p>Reports appear here once a video has been analysed.</p></Notice>}
    {!!list.data?.length && <div className="l-scroll"><table>
      <thead><tr><th>Recording</th><th>Started</th><th>Status</th><th className="u-num">Median advice, km/h</th><th>Download</th><th><span className="u-hidden">Delete</span></th></tr></thead>
      <tbody>{list.data.map(row)}</tbody></table></div>}
  </>;
}
