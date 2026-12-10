import { useEffect, useState, type ReactNode } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Empty, PageHead } from "../components/ui";
import { api } from "../services/api";
import { when } from "../services/format";
import { useAnalysis, useLoad } from "../services/hooks";
import type { Analysis, Frame } from "../services/types";

const KEY = "sightline.analysis";
export const currentId = () => localStorage.getItem(KEY);
export const setCurrentId = (id: string) => localStorage.setItem(KEY, id);

/** Page frame for views of one stored analysis: picks it from the URL, or the newest one. */
export function AnalysisPage({ base, title, intro, children }:
  { base: string; title: string; intro: string; children: (a: Analysis, f: Frame[], at: number, setAt: (i: number) => void) => ReactNode }) {
  const { id } = useParams();
  const go = useNavigate();
  const list = useLoad(api.analyses);
  const { analysis, frames, error } = useAnalysis(id);
  const [at, setAt] = useState(0);

  useEffect(() => {
    if (!id && list.data?.length) go(`${base}/${list.data[0].id}`, { replace: true });
  }, [id, list.data, base, go]);
  useEffect(() => {
    setAt(0);
    if (id) setCurrentId(id);
  }, [id]);
  useEffect(() => {
    if (error && id === currentId()) localStorage.removeItem(KEY);
  }, [error, id]);

  const i = Math.min(at, Math.max(frames.length - 1, 0));
  return <>
    <PageHead title={title} intro={intro}>
      {!!list.data?.length && <div className="pick"><label htmlFor="pick">Analysis</label>
        <select id="pick" value={id ?? ""} onChange={(e) => go(`${base}/${e.target.value}`)}>
          {!list.data.some((a) => a.id === id) && <option value={id ?? ""}>Select an analysis</option>}
          {list.data.map((a) => <option key={a.id} value={a.id}>{a.name}, {when(a.created)}</option>)}
        </select></div>}
    </PageHead>
    {(error || list.error) && <p className="error">{error || list.error}</p>}
    {list.data && !list.data.length && <Empty>No video has been analysed yet. Start one under <a href="/live">Live analysis</a>.</Empty>}
    {analysis && !frames.length && <Empty>{analysis.error ?? "The analysis has started. The first frame will appear here."}</Empty>}
    {analysis && frames.length > 0 && children(analysis, frames, i, setAt)}
  </>;
}
