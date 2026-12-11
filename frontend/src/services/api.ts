import type { Analysis, Frame, Model, Risk, SafeSpeedResult, Sample, EngineSettings, SettingsResponse, StoredEvent, SystemStatus, Video } from "../types";

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

/** Turns error bodies into one readable sentence. */
export function errorText(body: unknown, status: number): string {
  const d = (body as { detail?: unknown } | null)?.detail;
  if (typeof d === "string") return d;
  if (Array.isArray(d)) {
    return d.map((e) => {
      const field = (e.loc as unknown[])?.filter((x) => x !== "body").join(" ").replaceAll("_", " ");
      return `${field ? field + ": " : ""}${String(e.msg).replace(/^Value error, /, "")}`;
    }).join(". ");
  }
  return status >= 500 ? "The server could not complete the request. Check that the backend is running." : `Request failed (${status}).`;
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`/api${path}`, init);
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new ApiError(0, "The backend is not reachable. Start it and try again.");
  }
  if (r.status === 401 && path !== "/session") window.dispatchEvent(new Event("sightline:signed-out"));
  if (!r.ok) throw new ApiError(r.status, errorText(await r.json().catch(() => null), r.status));
  return r.status === 204 ? (undefined as T) : r.json();
}

const json = (method: string, body: unknown): RequestInit =>
  ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export interface StartBody {
  video_id: string; rate_hz: number; start_s: number; end_s: number | null;
  speed_source: "none" | "simulated" | "log"; simulated_speed_kmh: number | null; settings?: EngineSettings;
}
export interface CalcBody {
  clear_distance_m: number; curve_radius_m: number | null; speed_kmh: number | null; apply_margin: boolean; settings?: EngineSettings;
}

export const api = {
  session: () => call<{ required: boolean; signed_in: boolean }>("/session"),
  signIn: (key: string) => call("/session", json("POST", { key })),
  signOut: () => call("/session", { method: "DELETE" }),
  models: () => call<{ models: Model[]; device: "CPU" }>("/models"),
  settings: () => call<SettingsResponse>("/settings"),
  saveSettings: (s: EngineSettings) => call<SettingsResponse>("/settings", json("PUT", s)),
  samples: () => call<Sample[]>("/samples"),
  useSample: (key: string) => call<Video>(`/samples/${encodeURIComponent(key)}`, { method: "POST" }),
  upload: (file: File, log: File | null) => {
    const f = new FormData();
    f.append("file", file);
    if (log) f.append("speed_log", log);
    return call<Video>("/videos", { method: "POST", body: f });
  },
  start: (b: StartBody) => call<{ id: string }>("/analyses", json("POST", b)),
  analyses: () => call<Analysis[]>("/analyses"),
  analysis: (id: string) => call<Analysis>(`/analyses/${id}`),
  frames: (id: string, after = -1) => call<Frame[]>(`/analyses/${id}/frames?after=${after}`),
  events: (id: string) => call<StoredEvent[]>(`/analyses/${id}/events`),
  system: () => call<SystemStatus>("/system"),
  pause: (id: string) => call(`/analyses/${id}/pause`, { method: "POST" }),
  resume: (id: string) => call(`/analyses/${id}/resume`, { method: "POST" }),
  cancel: (id: string) => call(`/analyses/${id}/cancel`, { method: "POST" }),
  remove: (id: string) => call(`/analyses/${id}`, { method: "DELETE" }),
  safeSpeed: (b: CalcBody, signal?: AbortSignal) => call<SafeSpeedResult>("/safe-speed", { ...json("POST", b), signal }),
  risk: (b: CalcBody, signal?: AbortSignal) =>
    call<{ risk: Risk; explanation: string }>("/risk", { ...json("POST", b), signal }),
  imageUrl: (id: string, seq: number) => `/api/analyses/${id}/frames/${seq}/image`,
  reportUrl: (id: string, fmt: string) => `/api/analyses/${id}/report.${fmt}`,
};

/** Live sessions keep no pictures unless recording was switched on. */
export const pictureOf = (a: Analysis, f: Frame) => (a.request.live && !a.request.pictures ? null : api.imageUrl(a.id, f.seq));
