import { useState } from "react";
import { Link } from "react-router-dom";
import { Empty, PageHead } from "../components/ui";
import { api } from "../services/api";
import { advice, when } from "../services/format";
import { useLoad } from "../services/hooks";

export function Reports() {
  const list = useLoad(api.analyses), [ask, setAsk] = useState<string | null>(null), [error, setError] = useState("");
  const remove = async (id: string) => {
    try { await api.remove(id); setAsk(null); list.reload(); } catch (e) { setError((e as Error).message); }
  };
  return <>
    <PageHead title="Reports" intro="The printable report carries the highest-risk frame, the speed chart and every assumption used. CSV and JSON hold all frames." />
    {(error || list.error) && <p className="error">{error || list.error}</p>}
    {list.data && !list.data.length && <Empty>Reports appear here once a video has been analysed.</Empty>}
    {!!list.data?.length && <div className="scroll-x"><table>
      <thead><tr><th>Recording</th><th>Started</th><th>Status</th><th className="num">Median advice</th><th>Download</th><th><span className="sr">Delete</span></th></tr></thead>
      <tbody>{list.data.map((a) => { const busy = a.status === "queued" || a.status === "running"; return <tr key={a.id}>
        <td><Link to={`/inspect/${a.id}`}>{a.name}</Link></td><td>{when(a.created)}</td>
        <td>{a.status}{a.error && <div className="small muted">{a.error}</div>}</td>
        <td className="num">{advice(a.summary?.median_recommended_kmh)} km/h</td>
        <td>{busy ? "When finished" : <span className="row">{[["html", "Report"], ["csv", "CSV"], ["json", "JSON"]].map(([f, n]) => <a key={f} href={api.reportUrl(a.id, f)} download>{n}</a>)}</span>}</td>
        <td>{!busy && (ask === a.id ? <span className="row"><button className="danger" onClick={() => remove(a.id)}>Delete permanently</button><button onClick={() => setAsk(null)}>Keep</button></span>
          : <button className="plain" onClick={() => setAsk(a.id)}>Delete</button>)}</td></tr>; })}</tbody></table></div>}
  </>;
}
