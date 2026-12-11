import { useSyncExternalStore } from "react";

/** Choices that belong to this browser. Engineering assumptions live on the server instead. */
export interface Preferences {
  sidebarCollapsed: boolean;
  resolution: 360 | 480 | 720;      // height of the frames sent for analysis
  adaptive: boolean;                 // step the resolution down when results arrive late
  targetHz: number;
  detail: "fast" | "full";
  record: boolean;
  history: boolean;                  // keep a summary, events and occasional readings of live sessions, no pictures
  sound: boolean;
  volume: number;                    // 0.1 to 1
  popups: boolean;
  alertFrom: "caution" | "warning" | "critical";
  keepAwake: boolean;
}

export const DEFAULTS: Preferences = {
  sidebarCollapsed: false, resolution: 480, adaptive: true, targetHz: 5, detail: "fast", record: false, history: true,
  sound: false, volume: 0.6, popups: true, alertFrom: "warning", keepAwake: true,
};

const KEY = "sightline.preferences";
const listeners = new Set<() => void>();

function read(): Preferences {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, unknown>;
    const same = Object.entries(DEFAULTS).filter(([k, v]) => typeof saved[k] === typeof v).map(([k]) => [k, saved[k]]);
    return { ...DEFAULTS, ...Object.fromEntries(same) };
  } catch { return DEFAULTS; }
}
let now = read();

export const preferences = () => now;
export function setPreferences(change: Partial<Preferences>): void {
  now = { ...now, ...change };
  try { localStorage.setItem(KEY, JSON.stringify(now)); } catch { /* storage may be blocked; the choice then lasts for this visit */ }
  listeners.forEach((f) => f());
}
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
export const usePreferences = () => useSyncExternalStore(subscribe, preferences);
