import type { Frame, StoredEvent } from "../types";
import { clock, num } from "../utils/format";
import { EventList } from "./EventList";

const nearest = (frames: Frame[], t: number) => frames.reduce((b, f, i) => (Math.abs(f.time_s - t) < Math.abs(frames[b].time_s - t) ? i : b), 0);

/** Events of a stored session. They were raised by the same rules as in live monitoring. */
export function EventLog({ events, frames = [], onSelect, keep = () => true, limit }:
  { events: StoredEvent[]; frames?: Frame[]; onSelect?: (i: number) => void; keep?: (e: StoredEvent) => boolean; limit?: number }) {
  return <EventList none={events.length ? "No event matches this filter." : "Nothing in this session needed attention."} rows={events.filter(keep).slice(0, limit).map((e) => ({
    key: String(e.id), time: clock(e.from_s), severity: e.severity, title: e.title, detail: e.detail,
    meta: <>{e.state === "resolved" ? `Lasted ${num(e.to_s - e.from_s, 1)} s` : "Active"}{e.confidence !== null && `, score ${num(e.confidence, 2)}`}
      {onSelect && frames.length > 0 && <><br /><button className="button--plain" onClick={() => onSelect(nearest(frames, e.from_s))}>Show frame</button></>}</>,
  }))} />;
}
