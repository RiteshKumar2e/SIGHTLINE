import type { ReactNode } from "react";
import "../styles/notice.css";
import type { SpeedSource } from "../types";

export function Notice({ warn, bad, small, title, children }: { warn?: boolean; bad?: boolean; small?: boolean; title?: string; children?: ReactNode }) {
  return <div className={`notice${warn ? " notice--warn" : ""}${bad ? " notice--bad" : ""}${small ? " notice--small" : ""}`} role={bad ? "alert" : undefined}>
    {title && <p className="notice__title">{title}</p>}{children}</div>;
}

const MODES: Record<SpeedSource, string> = {
  none: "No vehicle speed: risk not assessed", simulated: "Hypothetical speed, typed in", manual: "Hypothetical speed, typed in",
  log: "Measured speed from a log file", sensor: "Measured speed from a sensor",
};
export function SpeedMode({ source }: { source: SpeedSource }) {
  return <span className={`mode-tag${source === "simulated" || source === "manual" ? " mode-tag--hypothetical" : ""}`}>{MODES[source]}</span>;
}
