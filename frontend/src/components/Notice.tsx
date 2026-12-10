import type { ReactNode } from "react";
import "../styles/notice.css";

export function Notice({ warn, small, children }: { warn?: boolean; small?: boolean; children: ReactNode }) {
  return <div className={`notice${warn ? " notice--warn" : ""}${small ? " notice--small" : ""}`}>{children}</div>;
}

export type SpeedSource = "none" | "simulated" | "log";

export function SpeedMode({ source }: { source: SpeedSource }) {
  return <span className="mode-tag">{{
    none: "No vehicle speed: risk not assessed", simulated: "Simulation mode: hypothetical speed", log: "Measured speed from log file",
  }[source]}</span>;
}
