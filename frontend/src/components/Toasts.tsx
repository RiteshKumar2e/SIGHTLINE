import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import "../styles/toast.css";
import { Icon } from "./Icon";

export interface Toast { title: string; detail?: ReactNode; kind?: "plain" | "warn" | "critical" }
const Context = createContext<(t: Toast) => void>(() => undefined);
export const useToast = () => useContext(Context);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [list, setList] = useState<(Toast & { id: number })[]>([]), next = useRef(0);
  const drop = useCallback((id: number) => setList((l) => l.filter((t) => t.id !== id)), []);
  const add = useCallback((t: Toast) => {
    const id = ++next.current;
    setList((l) => [...l.slice(-2), { ...t, id }]);
    window.setTimeout(() => drop(id), t.kind === "critical" ? 10_000 : 6000);
  }, [drop]);
  return <Context value={add}>{children}
    <div className="toasts" role="status" aria-live="polite">
      {list.map((t) => <div key={t.id} className={`toast${t.kind && t.kind !== "plain" ? ` toast--${t.kind}` : ""}`}>
        <strong>{t.title}</strong>
        <button className="button--quiet toast__close" aria-label="Dismiss" onClick={() => drop(t.id)}><Icon name="close" size={16} /></button>
        {t.detail && <div className="toast__detail">{t.detail}</div>}
      </div>)}
    </div>
  </Context>;
}
