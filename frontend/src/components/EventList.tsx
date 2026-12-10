import type { ReactNode } from "react";
import "../styles/events.css";
import type { Severity } from "../types";
import { SeverityMark } from "./RiskMark";

export interface EventRow { key: string; time: string; severity: Severity; title: ReactNode; detail: ReactNode; meta?: ReactNode }

export function EventList({ rows, none }: { rows: EventRow[]; none: string }) {
  if (!rows.length) return <p className="events__none">{none}</p>;
  return <ul className="events">{rows.map((r) => <li key={r.key} className="events__item">
    <span className="events__time">{r.time}</span><SeverityMark severity={r.severity} />
    <div><p className="events__title">{r.title}</p><p className="events__detail">{r.detail}</p></div>
    <span className="events__meta">{r.meta}</span></li>)}</ul>;
}
