import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { socket } from "../services/socket";
import type { SystemStatus } from "../types";

export type Link = "connecting" | "connected" | "lost";
interface System { link: Link; status: SystemStatus | null }
const Context = createContext<System>({ link: "connecting", status: null });

/** Connection and server status. The status is dropped when the connection is, so old figures never look current. */
export function SystemProvider({ children }: { children: ReactNode }) {
  const [s, set] = useState<System>({ link: "connecting", status: null });
  useEffect(() => {
    const on = () => set((p) => ({ ...p, link: "connected" }));
    const off = () => set({ link: "lost", status: null });
    const refused = (e: Error) => {
      if (e.message === "signed-out") window.dispatchEvent(new Event("sightline:signed-out"));
      set({ link: "lost", status: null });
    };
    const news = (status: SystemStatus) => set({ link: "connected", status });
    socket.on("connect", on); socket.on("disconnect", off); socket.on("connect_error", refused); socket.on("system", news);
    const opening = window.setTimeout(() => socket.connect()); // React runs effects twice in development; this opens one connection, not two
    return () => {
      window.clearTimeout(opening);
      socket.off("connect", on); socket.off("disconnect", off); socket.off("connect_error", refused); socket.off("system", news);
      socket.disconnect();
    };
  }, []);
  return <Context value={s}>{children}</Context>;
}
export const useSystem = () => useContext(Context);
