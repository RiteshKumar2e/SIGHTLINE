import { useCallback, useEffect, useRef, useState } from "react";
import { socketUrl } from "../services/api";
import type { Frame } from "../types";

const MAX_SIDE = 960;

/** Sends camera frames one at a time: the next leaves only after the previous result arrives. */
export function useLiveCamera(speed: number | null) {
  const video = useRef<HTMLVideoElement>(null);
  const stop = useRef<() => void>(() => {});
  const socket = useRef<WebSocket | null>(null);
  const speedRef = useRef(speed);
  const [state, setState] = useState<"off" | "starting" | "on">("off");
  const [error, setError] = useState("");
  const [shot, setShot] = useState<{ frame: Frame; src: string } | null>(null);

  useEffect(() => {
    speedRef.current = speed;
    if (socket.current?.readyState === WebSocket.OPEN) socket.current.send(JSON.stringify({ speed_kmh: speed }));
  }, [speed]);

  const start = useCallback(async () => {
    setError("");
    setShot(null);
    setState("starting");
    if (!navigator.mediaDevices) {
      setState("off");
      setError("This browser allows camera access only on https or localhost.");
      return;
    }
    let media: MediaStream;
    try {
      media = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 } } });
    } catch (e) {
      setState("off");
      setError((e as Error).name === "NotAllowedError" ? "Camera permission was refused." : "No camera could be opened.");
      return;
    }
    const el = video.current;
    if (!el) { // the page was left while the permission prompt was open
      media.getTracks().forEach((t) => t.stop());
      return;
    }
    const ws = new WebSocket(socketUrl("/ws/live"));
    const canvas = document.createElement("canvas");
    socket.current = ws;
    let live = true, url = "", pending = "";
    stop.current = () => {
      if (!live) return;
      live = false;
      ws.close();
      media.getTracks().forEach((t) => t.stop());
      el.srcObject = null;
      setState("off");
    };
    const send = () => {
      if (!live) return;
      const k = Math.min(1, MAX_SIDE / Math.max(el.videoWidth, el.videoHeight));
      canvas.width = Math.round(el.videoWidth * k);
      canvas.height = Math.round(el.videoHeight * k);
      canvas.getContext("2d")!.drawImage(el, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((b) => {
        if (!b || !live || ws.readyState !== WebSocket.OPEN) return;
        pending = URL.createObjectURL(b);
        ws.send(b);
      }, "image/jpeg", 0.85);
    };
    el.srcObject = media;
    await el.play().catch(() => {});
    const opened = () => {
      setState("on");
      ws.send(JSON.stringify({ speed_kmh: speedRef.current }));
      send();
    };
    if (ws.readyState === WebSocket.OPEN) opened();
    else ws.onopen = opened;
    ws.onmessage = (m) => {
      const r = JSON.parse(m.data);
      if (r.error) {
        setError(r.error);
        window.setTimeout(send, 1000);
        return;
      }
      setError("");
      setShot({ frame: { ...r, seq: r.index }, src: pending }); // drawn on the exact frame it came from
      if (url) URL.revokeObjectURL(url);
      url = pending;
      send();
    };
    ws.onclose = () => {
      if (live) {
        setError((was) => was || "The live connection closed.");
        stop.current();
      }
    };
  }, []);

  useEffect(() => () => stop.current(), []);
  return { video, state, error, shot, start, stop: () => stop.current() };
}
