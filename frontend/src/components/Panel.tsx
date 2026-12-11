import type { ReactNode } from "react";
import "../styles/panel.css";

/** A titled region. `flush` lets a table or a picture reach the edges. */
export function Panel({ title, note, action, flush, id, className = "", children }:
  { title?: string; note?: ReactNode; action?: ReactNode; flush?: boolean; id?: string; className?: string; children: ReactNode }) {
  return <section className={`panel${flush ? " panel--flush" : ""}${className ? ` ${className}` : ""}`} id={id}>
    {title && <div className="panel__head"><h2>{title}</h2>{note && <span className="panel__note">{note}</span>}{action && <div className="panel__action">{action}</div>}</div>}
    <div className="panel__body">{children}</div>
  </section>;
}
