import { useCallback, useEffect, useRef, useState } from "react";
import { api, socketUrl } from "./api";
import type { Analysis, Frame } from "./types";

/** Loads once and on reload(). `data` keeps its last value while reloading. */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [n, setN] = useState(0);
  useEffect(() => {
    let live = true;
    fn().then((d) => live && (setData(d), setError("")), (e: Error) => live && setError(e.message));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, n]);
  return { data, error, reload: useCallback(() => setN((x) => x + 1), []) };
}

/** Follows an analysis: status over WebSocket, frames fetched as they appear. */
export function useAnalysis(id: string | undefined) {
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [frames, setFrames] = useState<Frame[]>([]);
  const [error, setError] = useState("");
  const last = useRef(-1);

  useEffect(() => {
    setAnalysis(null); setFrames([]); setError("");
    last.current = -1;
    if (!id) return;
    let live = true, busy = false, again = false, retry = 0;
    let ws: WebSocket | null = null;

    const pull = async () => {
      if (busy) { again = true; return; }
      busy = true;
      try {
        do {
          again = false;
          const [a, fs] = await Promise.all([api.analysis(id), api.frames(id, last.current)]);
          if (!live) return;
          setAnalysis(a);
          if (fs.length) {
            last.current = fs[fs.length - 1].seq;
            setFrames((p) => [...p, ...fs]);
          }
        } while (again);
      } catch (e) {
        if (live) setError((e as Error).message);
      } finally { busy = false; }
    };

    const connect = () => {
      ws = new WebSocket(socketUrl(`/ws/analyses/${id}`));
      let active = true;
      ws.onmessage = (m) => {
        retry = 0;
        active = ["queued", "running"].includes(JSON.parse(m.data).status);
        pull();
      };
      ws.onclose = (e) => {
        if (live && active && e.code < 4000 && retry < 5) window.setTimeout(() => live && connect(), 500 * 2 ** retry++);
      };
    };
    pull();
    connect();
    return () => { live = false; ws?.close(); };
  }, [id]);

  return { analysis, frames, error, setAnalysis };
}
