import { useEffect, useId, useRef, type ReactNode } from "react";
import "../styles/dialog.css";
import { Icon } from "./Icon";

/** The browser's own modal: focus stays inside, Escape closes, and focus returns to where it was. */
function useModal(open: boolean) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (open && d && !d.open) d.showModal();
    if (!open && d?.open) d.close();
  }, [open]);
  return ref;
}

export function ConfirmDialog({ open, title, text, action, danger, onConfirm, onClose, busy }:
  { open: boolean; title: string; text: ReactNode; action: string; danger?: boolean; busy?: boolean; onConfirm: () => void; onClose: () => void }) {
  const ref = useModal(open), id = useId();
  return <dialog ref={ref} className="dialog" aria-labelledby={id} onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose(); }}>
    <h2 id={id}>{title}</h2><div className="dialog__text">{text}</div>
    <div className="dialog__actions">
      <button autoFocus onClick={onClose}>Cancel</button>
      <button className={danger ? "button--danger" : "button--primary"} disabled={busy} onClick={onConfirm}>{action}</button>
    </div>
  </dialog>;
}

export function Sheet({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
  const ref = useModal(open), id = useId();
  return <dialog ref={ref} className="sheet" aria-labelledby={id} onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose(); }}>
    <div className="sheet__head"><h2 id={id}>{title}</h2><button className="button--quiet button--icon" aria-label="Close" onClick={onClose}><Icon name="close" /></button></div>
    {open && children}
  </dialog>;
}
