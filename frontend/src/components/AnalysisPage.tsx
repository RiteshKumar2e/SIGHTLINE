import { useEffect, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useAnalysis } from "../hooks/useAnalysis";
import { useLoad } from "../hooks/useLoad";
import { api } from "../services/api";
import type { Analysis, Frame } from "../types";
import { clearCurrentId, currentId, setCurrentId } from "../utils/current";
import { when } from "../utils/format";
import { Notice } from "./Notice";
import { PageHeader } from "./PageHeader";

type Render = (a: Analysis, frames: Frame[], at: number, setAt: (i: number) => void) => ReactNode;

/** Frame for pages about one stored analysis. Takes it from the URL, or opens the newest one. */
export function AnalysisPage({ base, title, intro, children }: { base: string; title: string; intro: string; children: Render }) {
  const { id } = useParams();
  const go = useNavigate();
  const list = useLoad(api.analyses);
  const { analysis, frames, error } = useAnalysis(id);
  const [at, setAt] = useState(0);

  useEffect(() => {
    if (!id && list.data?.length) go(`${base}/${list.data[0].id}`, { replace: true });
  }, [id, list.data, base, go]);
  useEffect(() => { setAt(0); if (id) setCurrentId(id); }, [id]);
  useEffect(() => { if (error && id === currentId()) clearCurrentId(); }, [error, id]);

  const problem = error || list.error;
  return <>
    <PageHeader title={title} intro={intro}>
      {!!list.data?.length && <div className="page-header__pick"><label htmlFor="pick">Analysis</label>
        <select id="pick" value={id ?? ""} onChange={(e) => go(`${base}/${e.target.value}`)}>
          {!list.data.some((a) => a.id === id) && <option value={id ?? ""}>Select an analysis</option>}
          {list.data.map((a) => <option key={a.id} value={a.id}>{a.name}, {when(a.created)}</option>)}
        </select></div>}
    </PageHeader>
    {problem && <p className="u-error" role="alert">{problem}</p>}
    {list.data && !list.data.length && <Notice><p>No video has been analysed yet. Start one under <Link to="/live">Live analysis</Link>.</p></Notice>}
    {analysis && !frames.length && <Notice><p>{analysis.error ?? "The analysis has started. The first frame will appear here."}</p></Notice>}
    {analysis && frames.length > 0 && children(analysis, frames, Math.min(at, frames.length - 1), setAt)}
  </>;
}
