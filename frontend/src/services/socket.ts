import { io, type Socket } from "socket.io-client";
import type { Analysis, LiveResult, RoadEvent, SystemStatus } from "../types";

type Reply<T = unknown> = { ok: true; data?: T } | { ok: false; code: string; message: string };
type Ack<T = unknown> = (r: Reply<T>) => void;

export interface LiveStart {
  client: string; source: "device" | "recording"; sample?: string; max_hz: number; detail: "full" | "fast"; record: boolean; history: boolean;
  speed_mode: SpeedMode; speed_kmh: number | null;
}
export type SpeedMode = "none" | "manual" | "sensor";

interface FromServer {
  "live:result": (r: LiveResult, picture: ArrayBuffer | null) => void;
  "live:events": (e: RoadEvent[]) => void;
  "live:problem": (p: { code: "model" | "frame"; message: string }) => void;
  "live:source": (s: { state: "connected" | "ended" | "failed"; detail: string }) => void;
  "live:stopped": (s: { saved: string | null; reason: "request" | "taken" }) => void;
  "analysis:update": (id: string, p: Pick<Analysis, "status" | "progress" | "error"> | null) => void;
  system: (s: SystemStatus) => void;
}
interface ToServer {
  "live:start": (o: LiveStart, ack: Ack) => void;
  "live:frame": (meta: { seq: number; captured_at: string }, jpeg: ArrayBuffer, ack: () => void) => void;
  "live:speed": (o: { mode: SpeedMode; speed_kmh: number | null }, ack: Ack) => void;
  "live:sensor": (reading: { kmh: number | null; accuracy_m: number | null }) => void;
  "live:pause": (ack: Ack) => void;
  "live:resume": (ack: Ack) => void;
  "live:turned": () => void;
  "live:stop": (ack: Ack<{ saved: string | null }>) => void;
  "analysis:watch": (id: string) => void;
  "analysis:unwatch": (id: string) => void;
}

/** One connection for the whole page. It reconnects by itself, waiting up to 8 s between attempts. */
export const socket: Socket<FromServer, ToServer> = io({
  autoConnect: false, transports: ["websocket", "polling"], reconnectionDelay: 500, reconnectionDelayMax: 8000, timeout: 8000,
});

export class SocketError extends Error {
  constructor(public code: string, message: string) { super(message); }
}

/** Turns an acknowledged command into a promise that always settles. */
export function ask<T>(send: (ack: Ack<T>) => void, ms = 15000): Promise<T | undefined> {
  return new Promise((ok, fail) => {
    const timer = window.setTimeout(() => fail(new SocketError("timeout", "The backend did not answer in time.")), ms);
    send((r) => {
      window.clearTimeout(timer);
      if (r.ok) ok(r.data);
      else fail(new SocketError(r.code, r.message));
    });
  });
}
