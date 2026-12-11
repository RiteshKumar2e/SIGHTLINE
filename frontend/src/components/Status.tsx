import type { ReactNode } from "react";
import "../styles/status.css";

export type StatusKind = "good" | "wait" | "off" | "bad";
export const Status = ({ kind, children }: { kind: StatusKind; children: ReactNode }) =>
  <span className={`status status--${kind}`}><i className="status__dot" aria-hidden="true" />{children}</span>;

export const Empty = ({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) =>
  <div className="empty"><h2>{title}</h2>{children && <div className="empty__text">{children}</div>}{action && <div className="empty__action">{action}</div>}</div>;

export const Loading = ({ children = "Loading" }: { children?: ReactNode }) =>
  <div className="loading" role="status"><span className="loading__bar" aria-hidden="true" />{children}</div>;

/** Tab list with arrow-key movement. The panel is rendered by the caller with the same id. */
export function Tabs<T extends string>({ tabs, at, onChange, label, id, side }: { tabs: readonly (readonly [T, string])[]; at: T; onChange: (t: T) => void; label: string; id: string; side?: boolean }) {
  const move = (e: React.KeyboardEvent, i: number) => {
    const step = { ArrowRight: 1, ArrowLeft: -1, ...(side && { ArrowDown: 1, ArrowUp: -1 }) }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = tabs[(i + step + tabs.length) % tabs.length][0];
    onChange(next);
    document.getElementById(`${id}-${next}`)?.focus();
  };
  return <div className={`tabs${side ? " tabs--side" : ""}`} role="tablist" aria-label={label}>
    {tabs.map(([k, name], i) => <button type="button" key={k} id={`${id}-${k}`} role="tab" className="tabs__tab" aria-selected={k === at} aria-controls={`${id}-panel`} tabIndex={k === at ? 0 : -1}
      onClick={() => onChange(k)} onKeyDown={(e) => move(e, i)}>{name}</button>)}
  </div>;
}

export function Pagination({ page, size, total, onChange }: { page: number; size: number; total: number; onChange: (p: number) => void }) {
  if (!total) return null;
  const last = Math.max(Math.ceil(total / size) - 1, 0);
  return <nav className="pages" aria-label="Pages">
    <span>{page * size + 1} to {Math.min((page + 1) * size, total)} of {total}</span>
    {last > 0 && <span className="l-row"><button disabled={page === 0} onClick={() => onChange(page - 1)}>Previous</button><button disabled={page === last} onClick={() => onChange(page + 1)}>Next</button></span>}
  </nav>;
}
