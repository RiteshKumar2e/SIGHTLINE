import type { LiveResult, RoadEvent, Spread } from "../types";
import { spread } from "../utils/spread";
import { preferences } from "../utils/preferences";
import { ask, socket, SocketError, type SpeedMode } from "./socket";

export type Phase = "idle" | "starting" | "running" | "paused" | "suspended" | "reconnecting";
export type SensorState = "off" | "waiting" | "receiving" | "no-speed" | "denied" | "unavailable";
export interface LiveEvent extends RoadEvent { uid: string }
export interface Problem { title: string; detail: string }

export interface LiveState {
  phase: Phase;
  source: "device" | "recording";
  problem: Problem | null;
  notice: string;                                  // something changed by itself and the user should know
  cameras: { id: string; label: string }[];
  cameraId: string;
  cameraOn: boolean;
  result: LiveResult | null;
  resultAt: number;                                // performance.now() when it arrived
  roundTrip: number | null;                        // capture to result, measured in this browser
  roundTrips: Spread | null;                       // the same over the latest 300 results
  picture: string | null;                          // the exact frame the result belongs to
  height: number;                                  // frame height being sent
  events: LiveEvent[];
  startedAt: number | null;
  sensor: SensorState;
  sensorKmh: number | null;
  sensorAccuracy: number | null;                   // m
  sensorAt: number;                                // performance.now() of the latest reading
  saved: string | null;
  savedPictures: boolean;
}

const IDLE: LiveState = {
  phase: "idle", source: "device", problem: null, notice: "", cameras: [], cameraId: "", cameraOn: false, result: null, resultAt: 0,
  roundTrip: null, roundTrips: null, picture: null, height: 480, events: [], startedAt: null, sensor: "off", sensorKmh: null, sensorAccuracy: null, sensorAt: 0, saved: null, savedPictures: false,
};

const MAX_IN_FLIGHT = 2, TICK_MS = 25, MAX_EVENTS = 200, GIVE_UP_MS = 60_000, LATE_MS = 1200;
const CAMERA_PROBLEMS: Record<string, Problem> = {
  NotAllowedError: { title: "Camera permission was refused", detail: "Allow the camera for this site in the browser's address bar or site settings, then start again." },
  NotFoundError: { title: "No camera was found", detail: "Connect a camera, or use the test recording mode." },
  NotReadableError: { title: "The camera is in use", detail: "Another application may be holding it. Close that application and start again." },
  AbortError: { title: "The camera did not start", detail: "Start again. If this repeats, reconnect the camera." },
};
export const cameraProblem = (e: unknown): Problem => CAMERA_PROBLEMS[(e as Error).name] ?? { title: "The camera could not be opened", detail: (e as Error).message };

/**
 * One monitoring session: camera, capture, sending, results, reconnection and cleanup.
 * The next frame leaves just before the current one should be finished, and never while two are unanswered. That keeps
 * the server busy without frames ageing in a queue, and a slow server slows capture.
 */
export class LiveMonitor {
  private state = IDLE;
  private readonly listeners = new Set<() => void>();
  private readonly client = crypto.getRandomValues(new Uint32Array(4)).join("-");
  private video: HTMLVideoElement | null = null;
  private stream: MediaStream | null = null;
  private readonly canvas = document.createElement("canvas");
  private timer = 0;
  private giveUp = 0;
  private run = 0;                                 // increases when a session starts or stops, so late answers are ignored
  private link = 0;                                // increases with each server session
  private seq = 0;
  private inFlight = 0;
  private encoding = false;
  private lastCapture = 0;
  private inference = 0;                           // latest inference time reported by the server, ms
  private readonly sent = new Map<number, { at: number; url: string }>();
  private readonly delays: number[] = [];
  private readonly trips: number[] = [];
  private recording = false;
  private facing: "environment" | "user" = "environment";
  private sample = "";
  private speed: { mode: SpeedMode; speed_kmh: number | null } = { mode: "none", speed_kmh: null };
  private geo: number | null = null;
  private lock: WakeLockSentinel | null = null;
  private pausedByUser = false;

  constructor(private readonly alert: (e: LiveEvent) => void) {}

  subscribe = (f: () => void) => { this.listeners.add(f); return () => { this.listeners.delete(f); }; };
  snapshot = () => this.state;
  private set(change: Partial<LiveState>): void {
    this.state = { ...this.state, ...change };
    this.listeners.forEach((f) => f());
  }

  /** Called with the page's video element. Listeners live as long as the page does. */
  mount(): () => void {
    socket.on("connect", this.onConnect);
    socket.on("disconnect", this.onDisconnect);
    socket.on("live:result", this.onResult);
    socket.on("live:events", this.onEvents);
    socket.on("live:problem", this.onProblem);
    socket.on("live:source", this.onSource);
    socket.on("live:stopped", this.onTaken);
    document.addEventListener("visibilitychange", this.onVisibility);
    navigator.mediaDevices?.addEventListener("devicechange", this.listCameras);
    void this.listCameras();
    return () => {
      void this.stop();
      socket.off("connect", this.onConnect);
      socket.off("disconnect", this.onDisconnect);
      socket.off("live:result", this.onResult);
      socket.off("live:events", this.onEvents);
      socket.off("live:problem", this.onProblem);
      socket.off("live:source", this.onSource);
      socket.off("live:stopped", this.onTaken);
      document.removeEventListener("visibilitychange", this.onVisibility);
      navigator.mediaDevices?.removeEventListener("devicechange", this.listCameras);
    };
  }

  attach = (el: HTMLVideoElement | null): void => {
    this.video?.removeEventListener("resize", this.onTurned);
    this.video = el;
    if (!el) return;
    el.addEventListener("resize", this.onTurned); // fires when the phone is turned and the picture changes shape
    if (this.stream) { el.srcObject = this.stream; void el.play().catch(() => undefined); }
  };

  get active(): boolean { return this.state.phase !== "idle"; }

  async start(source: "device" | "recording", sample = ""): Promise<void> {
    if (this.active) return;
    const mine = ++this.run;
    this.sample = sample;
    this.pausedByUser = false;
    this.forget();
    this.set({ ...IDLE, cameras: this.state.cameras, cameraId: this.state.cameraId, phase: "starting", source, height: preferences().resolution });
    if (source === "device" && !(await this.openCamera(mine))) return;
    if (mine !== this.run) return;
    if (!socket.connected) return this.fail({ title: "The backend is not connected", detail: "Start the SIGHTLINE server, wait for the status in the header to read connected, then start again." });
    try { await this.open(mine); } catch (e) {
      if (mine === this.run) this.fail({ title: "Monitoring could not start", detail: (e as Error).message });
      return;
    }
    if (mine !== this.run) return;
    this.set({ startedAt: Date.now() });
    this.watchSpeed();
    void this.keepAwake();
  }

  /** Opens the server session, also after a lost connection. */
  private async open(mine: number): Promise<void> {
    const p = preferences();
    this.link++;
    this.inference = 0;
    this.inFlight = 0;
    this.recording = p.record;
    await ask((ack) => socket.emit("live:start", {
      client: this.client, source: this.state.source, sample: this.sample, max_hz: p.targetHz, detail: p.detail, record: p.record, history: p.history,
      speed_mode: this.speed.mode, speed_kmh: this.speed.mode === "manual" ? this.speed.speed_kmh : null,
    }, ack));
    if (mine !== this.run) { socket.emit("live:stop", () => undefined); return; } // stopped while the server was opening it
    window.clearTimeout(this.giveUp);
    if (this.pausedByUser) { await ask((ack) => socket.emit("live:pause", ack)); this.set({ phase: "paused" }); return; }
    this.set({ phase: "running" });
    this.schedule();
  }

  private async openCamera(mine: number, deviceId = this.state.cameraId): Promise<boolean> {
    if (!navigator.mediaDevices?.getUserMedia) {
      this.fail({ title: "This page cannot use the camera", detail: "Browsers allow the camera only over HTTPS or on localhost. Use the phone start command described in the README." });
      return false;
    }
    const size = { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30, max: 30 } };
    const tries: MediaStreamConstraints[] = [
      ...(deviceId ? [{ video: { deviceId: { exact: deviceId }, ...size }, audio: false }] : []),
      { video: { facingMode: { ideal: this.facing }, ...size }, audio: false }, { video: true, audio: false },
    ];
    let last: unknown = null;
    for (const c of tries) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia(c);
        if (mine !== this.run) { stream.getTracks().forEach((t) => t.stop()); return false; }
        this.useStream(stream);
        await this.listCameras();
        return true;
      } catch (e) {
        last = e;
        if (["NotAllowedError", "NotReadableError"].includes((e as Error).name)) break; // another request would fail the same way
      }
    }
    if (mine === this.run) this.fail(cameraProblem(last));
    return false;
  }

  private useStream(stream: MediaStream): void {
    this.closeCamera();
    this.stream = stream;
    const track = stream.getVideoTracks()[0];
    track?.addEventListener("ended", () => {
      if (this.stream === stream && this.active) this.fail({ title: "The camera was disconnected", detail: "Monitoring has stopped. Reconnect the camera and start again." });
    });
    if (this.video) { this.video.srcObject = stream; void this.video.play().catch(() => undefined); }
    this.set({ cameraOn: true, cameraId: track?.getSettings().deviceId ?? "" });
  }

  private closeCamera(): void {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    if (this.video) this.video.srcObject = null;
  }

  private listCameras = async (): Promise<void> => {
    const all = await navigator.mediaDevices?.enumerateDevices().catch(() => []) ?? [];
    const cameras = all.filter((d) => d.kind === "videoinput" && d.deviceId).map((d, i) => ({ id: d.deviceId, label: d.label.replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)$/i, "") || `Camera ${i + 1}` }));
    this.set({ cameras });
  };

  async chooseCamera(id: string): Promise<void> {
    if (!this.active) return this.set({ cameraId: id });
    await this.reopen(id);
  }

  /** Front and rear on a phone, or the next camera on a computer. */
  async flip(): Promise<void> {
    const { cameras, cameraId } = this.state;
    const touch = window.matchMedia("(pointer: coarse)").matches;
    this.facing = this.facing === "environment" ? "user" : "environment";
    const next = cameras[(cameras.findIndex((c) => c.id === cameraId) + 1) % Math.max(cameras.length, 1)];
    if (this.active) await this.reopen(touch ? "" : next?.id ?? "");
    else this.set({ cameraId: touch ? "" : next?.id ?? "" });
  }

  private async reopen(id: string): Promise<void> {
    this.closeCamera(); // phones allow one open camera at a time
    this.set({ cameraOn: false, result: null });
    if (await this.openCamera(this.run, id)) this.turned();
  }

  // capture

  private schedule(): void {
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => { if (this.state.phase === "running") { this.capture(); this.schedule(); } }, TICK_MS);
  }

  private capture(): void {
    const v = this.video;
    if (this.state.source !== "device" || !v || v.readyState < 2 || !v.videoWidth || this.encoding || this.inFlight >= MAX_IN_FLIGHT || !socket.connected) return;
    const since = performance.now() - this.lastCapture;
    if (since < 1000 / preferences().targetHz || (this.inFlight > 0 && (!this.inference || since < this.inference * 0.8))) return;
    this.lastCapture = performance.now();
    const k = Math.min(1, this.state.height / Math.min(v.videoWidth, v.videoHeight));
    this.canvas.width = Math.round(v.videoWidth * k);
    this.canvas.height = Math.round(v.videoHeight * k);
    this.canvas.getContext("2d")?.drawImage(v, 0, 0, this.canvas.width, this.canvas.height);
    const seq = this.seq++, at = performance.now(), captured_at = new Date().toISOString(), link = this.link;
    this.encoding = true;
    this.canvas.toBlob((blob) => {
      if (!blob) { this.encoding = false; return; }
      void blob.arrayBuffer().then((data) => {
        this.encoding = false;
        if (link !== this.link || this.state.phase !== "running" || !socket.connected) return;
        this.sent.set(seq, { at, url: URL.createObjectURL(blob) });
        this.inFlight++;
        socket.emit("live:frame", { seq, captured_at }, data, () => {
          if (link !== this.link) return;
          this.inFlight--;
          this.release(seq - MAX_IN_FLIGHT); // frames the server dropped never get a result
        });
      });
    }, "image/jpeg", 0.8);
  }

  private release(upTo: number): void {
    for (const [seq, s] of this.sent) if (seq <= upTo) { if (s.url !== this.state.picture) URL.revokeObjectURL(s.url); this.sent.delete(seq); }
  }

  private forget(): void {
    this.release(Infinity);
    if (this.state.picture) URL.revokeObjectURL(this.state.picture);
    this.delays.length = 0;
    this.trips.length = 0;
  }

  // messages

  private onResult = (r: LiveResult, picture: ArrayBuffer | null): void => {
    if (this.state.phase !== "running") return;
    this.inference = r.metrics.inference_ms;
    const sent = this.sent.get(r.seq), now = performance.now(), old = this.state.picture;
    const url = picture ? URL.createObjectURL(new Blob([picture], { type: "image/jpeg" })) : sent?.url ?? null;
    this.sent.delete(r.seq);
    const roundTrip = sent ? Math.round(now - sent.at) : null;
    if (roundTrip !== null && this.trips.push(roundTrip) > 300) this.trips.shift();
    this.set({ result: r, resultAt: now, roundTrip, roundTrips: spread(this.trips), picture: url, problem: null });
    if (old && old !== url) URL.revokeObjectURL(old);
    if (roundTrip !== null) this.adapt(roundTrip);
  };

  private adapt(ms: number): void {
    this.delays.push(ms);
    if (this.delays.length < 12) return;
    const median = [...this.delays].sort((a, b) => a - b)[6];
    this.delays.length = 0;
    if (!preferences().adaptive || median < LATE_MS || this.state.height <= 360) return;
    const height = this.state.height > 480 ? 480 : 360;
    this.set({ height, notice: `Results were arriving late, so frames are now sent at ${height}p.` });
  }

  private onEvents = (list: RoadEvent[]): void => {
    if (!this.active) return;
    const known = new Map(this.state.events.map((e) => [e.uid, e]));
    for (const e of list) {
      const event = { ...e, uid: `${this.link}-${e.id}` }, before = known.get(event.uid);
      known.set(event.uid, event);
      if (e.active && before?.severity !== e.severity) this.alert(event);
    }
    this.set({ events: [...known.values()].sort((a, b) => b.started.localeCompare(a.started)).slice(0, MAX_EVENTS) });
  };

  private onProblem = (p: { code: string; message: string }): void => {
    if (this.active) this.set({ problem: { title: p.code === "model" ? "The road models are not available" : "A frame could not be analysed", detail: p.message } });
  };

  private onSource = (s: { state: "connected" | "ended" | "failed"; detail: string }): void => {
    if (!this.active || s.state === "connected") return;
    if (s.state === "ended") void this.stop().then(() => this.set({ notice: s.detail }));
    else this.fail({ title: "The test recording could not be played", detail: s.detail });
  };

  private onTaken = (s: { saved: string | null; reason: string }): void => {
    if (s.reason === "taken") this.fail({ title: "Monitoring moved", detail: "This session was taken over from another connection." });
  };

  // connection and page state

  private onDisconnect = (): void => {
    if (!this.active) return;
    if (this.state.phase === "starting") return this.fail({ title: "The connection was lost", detail: "Monitoring did not start. Check the server and start again." });
    this.link++;
    this.set({ phase: "reconnecting", result: null, events: this.state.events.map((e) => ({ ...e, active: false, state: "resolved" as const })) });
    window.clearTimeout(this.giveUp);
    this.giveUp = window.setTimeout(() => this.fail({ title: "The connection was lost", detail: "The backend did not come back within a minute, so monitoring has stopped." }), GIVE_UP_MS);
  };

  private onConnect = (): void => {
    if (this.state.phase !== "reconnecting") return;
    if (document.hidden) return; // resumes when the page is visible again
    void this.open(this.run).then(() => this.set({ notice: "The connection was lost and has been restored." }), (e: SocketError) => {
      if (this.state.phase === "reconnecting") this.fail({ title: "Monitoring could not resume", detail: e.message });
    });
  };

  private onVisibility = (): void => {
    if (document.hidden) {
      if (this.state.phase !== "running") return;
      window.clearTimeout(this.timer);
      this.set({ phase: "suspended", result: null });
      socket.emit("live:pause", () => undefined);
      return;
    }
    void this.keepAwake();
    if (this.state.phase === "reconnecting" && socket.connected) return this.onConnect();
    if (this.state.phase === "suspended") void this.comeBack();
  };

  /** Back in the foreground: the camera and the server are checked before monitoring is called active again. */
  private async comeBack(): Promise<void> {
    const mine = this.run;
    const track = this.stream?.getVideoTracks()[0];
    if (this.state.source === "device" && (!track || track.readyState !== "live" || track.muted)) {
      this.closeCamera();
      if (!(await this.openCamera(mine))) return;
    } else void this.video?.play().catch(() => undefined);
    if (mine !== this.run || this.state.phase !== "suspended") return;
    if (!socket.connected) return this.onDisconnect();
    try {
      await ask((ack) => socket.emit("live:resume", ack));
      if (mine !== this.run) return;
      this.set({ phase: "running", notice: "Monitoring stopped while this page was in the background. It is running again." });
      this.schedule();
    } catch (e) { this.fail({ title: "Monitoring could not resume", detail: (e as Error).message }); }
  }

  private onTurned = (): void => this.turned();
  private turned(): void { if (this.active && socket.connected) socket.emit("live:turned"); }

  // controls

  async pause(): Promise<void> {
    if (this.state.phase !== "running") return;
    this.pausedByUser = true;
    window.clearTimeout(this.timer);
    this.set({ phase: "paused", result: null });
    await ask((ack) => socket.emit("live:pause", ack)).catch(() => undefined);
  }

  async resume(): Promise<void> {
    if (this.state.phase !== "paused") return;
    this.pausedByUser = false;
    if (!socket.connected) return this.onDisconnect();
    try {
      await ask((ack) => socket.emit("live:resume", ack));
      this.set({ phase: "running" });
      this.schedule();
    } catch (e) { this.fail({ title: "Monitoring could not resume", detail: (e as Error).message }); }
  }

  async stop(): Promise<void> {
    if (!this.active) return;
    const open = this.state.phase !== "starting";
    this.end({ notice: "" });
    if (!open || !socket.connected) return;
    const r = await ask<{ saved: string | null }>((ack) => socket.emit("live:stop", ack)).catch(() => undefined);
    if (r?.saved) this.set({ saved: r.saved, savedPictures: this.recording });
  }

  private fail(problem: Problem): void {
    const told = this.active && this.state.phase !== "starting" && socket.connected;
    this.end({ problem });
    if (told) socket.emit("live:stop", (r) => { if (r.ok && r.data?.saved) this.set({ saved: r.data.saved, savedPictures: this.recording }); });
  }

  private end(change: Partial<LiveState>): void {
    this.run++;
    this.link++;
    window.clearTimeout(this.timer);
    window.clearTimeout(this.giveUp);
    this.closeCamera();
    this.forget();
    this.unwatchSpeed();
    void this.lock?.release().catch(() => undefined);
    this.lock = null;
    this.set({ phase: "idle", cameraOn: false, result: null, picture: null, startedAt: null, sensor: "off", sensorKmh: null,
      events: this.state.events.map((e) => ({ ...e, active: false, state: "resolved" as const })), ...change });
  }

  dismissNotice(): void { this.set({ notice: "" }); }
  clearEvents(): void { this.set({ events: this.state.events.filter((e) => e.active) }); }

  // speed

  setSpeed(mode: SpeedMode, kmh: number | null): void {
    this.speed = { mode, speed_kmh: mode === "manual" ? kmh : null };
    if (this.active && socket.connected && this.state.phase !== "starting") socket.emit("live:speed", this.speed, () => undefined);
    if (this.active) this.watchSpeed();
  }

  /** Reads speed from the phone's satellite receiver. A receiver that gives no speed stays unknown. */
  private watchSpeed(): void {
    if (this.speed.mode !== "sensor") return this.unwatchSpeed();
    if (this.geo !== null) return;
    if (!navigator.geolocation) return this.set({ sensor: "unavailable" });
    this.set({ sensor: "waiting" });
    this.geo = navigator.geolocation.watchPosition((p) => {
      const v = p.coords.speed, kmh = v === null || !Number.isFinite(v) || v < 0 ? null : v * 3.6;
      const accuracy = Number.isFinite(p.coords.accuracy) ? p.coords.accuracy : null;
      this.set({ sensor: kmh === null ? "no-speed" : "receiving", sensorKmh: kmh, sensorAccuracy: accuracy, sensorAt: performance.now() });
      if (socket.connected) socket.emit("live:sensor", { kmh, accuracy_m: accuracy }); // the position itself stays here
    }, (e) => this.set({ sensor: e.code === e.PERMISSION_DENIED ? "denied" : "unavailable", sensorKmh: null }), { enableHighAccuracy: true, maximumAge: 1000 });
  }

  private unwatchSpeed(): void {
    if (this.geo !== null) navigator.geolocation.clearWatch(this.geo);
    this.geo = null;
    if (this.state.sensor !== "off") this.set({ sensor: "off", sensorKmh: null });
  }

  private async keepAwake(): Promise<void> {
    if (!preferences().keepAwake || !this.active || document.hidden || !("wakeLock" in navigator)) return;
    this.lock = await navigator.wakeLock.request("screen").catch(() => null);
    if (!this.active) { void this.lock?.release(); this.lock = null; }
  }
}
