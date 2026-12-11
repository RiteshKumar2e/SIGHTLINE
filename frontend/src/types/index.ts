export type Provenance = "measured" | "estimated" | "assumed" | "simulated" | "derived" | "unavailable";
/** What a speed recommendation is worth. The last two describe the source and the server, not a frame. */
export type OutputState = "VALID_ESTIMATE" | "LOW_CONFIDENCE" | "INSUFFICIENT_DATA" | "SENSOR_UNAVAILABLE" | "PROCESSING_ERROR";
export type Risk = "low" | "moderate" | "high" | "critical" | "insufficient";

/** value null means unknown. It is never shown as zero. */
export interface Quantity {
  value: number | null;
  unit: string;
  lower: number | null;
  upper: number | null;
  provenance: Provenance;
  note: string;
}

export interface Overlay {
  width: number;
  height: number;
  road: number[][][];
  lanes: number[][][];
  corridor: number[][][];
  point_row: number | null;
  lower_row: number | null;
}

export interface Frame {
  seq: number;
  index: number;
  time_s: number;
  valid: boolean;
  state: OutputState;
  doubts: string[];
  missing: string[];
  reasons: string[];
  speed: Quantity;
  recommended_speed: Quantity;
  point_speed: Quantity;
  sight_speed: Quantity;
  curve_speed: Quantity;
  is_fallback: boolean;
  guard_note: string;
  clear_distance: Quantity;
  stopping_distance: Quantity;
  recommended_stopping_distance: Quantity;
  curve_radius: Quantity;
  grade_hint: Quantity;
  fog_range: Quantity;
  risk: Risk;
  risk_text: string;
  limiting: string;
  cues: Record<string, number>;
  confidence: Quantity;
  light: string;
  haze: boolean;
  horizon_row: number;
  horizon_source: string;
  path_source: string;
  objects: {
    label: string; score: number; box: [number, number, number, number]; in_path: boolean; near_path: boolean; distance_m: number | null;
    track: { id: number; state: "new" | "tracked"; age_s: number; hits: number };
  }[];
  lost_objects: number;
  overlay: Overlay;
  timings_ms: Record<string, number>;
}

export type EngineSettings = Record<string, number | string | boolean | null>;

export interface SettingsResponse {
  settings: EngineSettings;
  saved: boolean;
  defaults: EngineSettings;
  schema: Record<string, { description?: string; minimum?: number; exclusiveMinimum?: number; maximum?: number; anyOf?: { minimum?: number; exclusiveMinimum?: number; maximum?: number }[] }>;
  friction: { key: string; label: string; source: string }[];
  calibration: {
    calibrated: boolean; source: string; frames: number; q_theta_mrad: number; q_kappa_per_km: number; ceiling_m: number;
    check: { target: number; held: number; low: number; high: number } | null;
  };
}

export interface VideoInfo { width: number; height: number; fps: number; frames: number; duration_s: number }
export interface Video {
  id: string; name: string; info: VideoInfo; has_speed_log: boolean; source: string; suggested?: EngineSettings; sample?: Sample;
}

export interface Summary {
  frames: number; valid_frames: number; state_counts: Partial<Record<OutputState, number>>; risk_counts: Partial<Record<Risk, number>>;
  limiting_counts: Record<string, number>; min_recommended_kmh: number | null; median_recommended_kmh: number | null;
  median_lower_distance_m: number | null; median_ms: number | null; worst_seq: number | null;
}

export type SpeedSource = "none" | "simulated" | "log" | "manual" | "sensor";

export interface Analysis {
  id: string; video_id: string | null; name: string; status: "queued" | "running" | "paused" | "done" | "failed" | "cancelled";
  progress: number; error: string | null; created: string; finished: string | null; info: VideoInfo;
  request: { speed_source: SpeedSource; simulated_speed_kmh: number | null; rate_hz: number; settings: EngineSettings; live?: boolean; pictures?: boolean };
  summary: Summary | null;
  models: { key: string; file: string; sha256: string }[];
}

export interface Sample {
  key: string; title: string; description: string; attribution: string; license: string; source_url: string;
  speed_log?: string; simulated_speed_kmh?: number; rate_hz?: number;
}

export interface Model {
  key: string; file: string; license: string; trained_on: string; role: string; caveat: string;
  required: boolean; state: "loaded" | "ready" | "not downloaded" | "error"; error: string | null;
}

export interface SafeSpeedResult {
  recommended_kmh: number; point_kmh: number; sight_kmh: number; curve_kmh: number; limiting: string;
  credited_distance_m: number; stopping_distance_m: number | null; reaction_distance_m: number | null;
  braking_distance_m: number | null; friction: { label: string; value: number; source: string };
  curve: { speed_kmh: number; distance_m: number | null }[];
}

export type Severity = "notice" | "caution" | "warning" | "critical";

export interface RoadEvent {
  id: number; key: string; severity: Severity; state: "confirmed" | "active" | "resolved"; title: string; detail: string; confidence: number | null;
  started: string; updated: string; active: boolean; frames: number;
  evidence: { frame: number; tracks?: number[]; distance_m?: number | null; speed_kmh?: number | null; limit_kmh?: number | null; data_state: OutputState };
}
/** An event in a stored session. The times are seconds from its beginning. */
export interface StoredEvent extends Omit<RoadEvent, "active"> { from_s: number; to_s: number }

/** Percentiles over the latest measurements. p99 needs a hundred of them. */
export interface Spread { n: number; mean: number; p50: number; p95: number; p99: number | null }

export interface LiveResult {
  seq: number; captured_at: string; frame: Omit<Frame, "seq">; events: RoadEvent[];
  safe_range: { low: number; high: number } | null;
  history: "saving" | "waiting" | "off";
  metrics: {
    received: number; analysed: number; skipped: number; failed: number; source_fps: number | null; analysed_fps: number | null;
    latency_ms: number; inference_ms: number;
    spread: { queue: Spread | null; inference: Spread | null; total: Spread | null };
  };
}

export interface SystemStatus {
  backend: string; message: string; uptime_s: number; processor: string; threads: number; cpu_percent: number | null;
  memory_mb: { server: number; free: number; total: number }; device: "CPU"; waiting_frames: number;
  models: { key: string; state: string }[];
  provider: string; last_frame: string | null; frames: number; problems: Record<string, number>;
  database: { state: "connecting" | "connected" | "unavailable" | "not configured"; message: string | null; schema: number | null; latency_ms: number | null };
  live: { source: string; paused: boolean; analysed_fps: number | null; latency_ms: number | null; received: number; skipped: number; failed: number } | null;
}
