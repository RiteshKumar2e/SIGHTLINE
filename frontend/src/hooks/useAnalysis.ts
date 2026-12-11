import { useEffect, useRef, useState } from "react";
import { api } from "../services/api";
import { socket } from "../services/socket";
import type { Analysis, Frame, StoredEvent } from "../types";

/** Follows an analysis: progress is pushed over the socket, frames are fetched as they appear. */
export function useAnalysis(id: string | undefined) {
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [frames, setFrames] = useState<Frame[]>([]);
  const [events, setEvents] = useState<StoredEvent[]>([]);
  const [error, setError] = useState("");
  const last = useRef(-1);

  useEffect(() => {
    setAnalysis(null); setFrames([]); setEvents([]); setError("");
    last.current = -1;
    if (!id) return;
    let live = true, busy = false, again = false;

    const pull = async () => {
      if (busy) { again = true; return; }
      busy = true;
      try {
        do {
          again = false;
          const [a, fs, es] = await Promise.all([api.analysis(id), api.frames(id, last.current), api.events(id)]);
          if (!live) return;
          setAnalysis(a);
          setEvents(es);
          setError("");
          if (fs.length) {
            last.current = fs[fs.length - 1].seq;
            setFrames((p) => [...p, ...fs]);
          }
        } while (again);
      } catch (e) {
        if (live) setError((e as Error).message);
      } finally { busy = false; }
    };
    const update = (which: string) => { if (which === id) pull(); };
    const watch = () => { socket.emit("analysis:watch", id); pull(); };
    socket.on("analysis:update", update);
    socket.on("connect", watch); // also after a reconnection
    if (socket.connected) watch(); else pull();
    return () => {
      live = false;
      socket.off("analysis:update", update);
      socket.off("connect", watch);
      if (socket.connected) socket.emit("analysis:unwatch", id);
    };
  }, [id]);

  return { analysis, frames, events, error };
}
