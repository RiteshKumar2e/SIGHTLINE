import type { Frame, Risk, Severity } from "../types";
import { capital, clock, num } from "../utils/format";
import { episodes, type Episode } from "../utils/episodes";
import { EventList } from "./EventList";

const LEVEL: Record<Risk, Severity> = { low: "notice", insufficient: "notice", moderate: "caution", high: "warning", critical: "critical" };
export const levelOf = (e: Episode) => LEVEL[e.risk];

/** Situations in a stored analysis that needed attention. The time is the position in the recording. */
export function EpisodeList({ frames, onSelect, keep = () => true, limit }: { frames: Frame[]; onSelect?: (i: number) => void; keep?: (e: Episode) => boolean; limit?: number }) {
  const all = episodes(frames), list = all.filter(keep).slice(0, limit);
  return <EventList none={all.length ? "No event matches this filter." : "Nothing in this recording needed attention."} rows={list.map((e) => ({
    key: `${e.from}-${e.cause}`, time: clock(e.start_s), severity: levelOf(e),
    title: e.risk === "insufficient" ? "Not enough evidence for advice" : `Limited by ${e.cause}`,
    detail: e.risk === "insufficient" ? capital(e.text) : e.text,
    meta: <>{e.frames} {e.frames === 1 ? "frame" : "frames"}{e.confidence !== null && `, score ${num(e.confidence, 2)}`}
      {onSelect && <><br /><button className="button--plain" onClick={() => onSelect(e.worst)}>Show frame</button></>}</>,
  }))} />;
}
