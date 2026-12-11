import { useEffect, useRef, useState, type ReactNode } from "react";
import "../styles/camera-check.css";
import { cameraProblem } from "../services/liveMonitor";

/** Shows this device's camera on request, to aim it. Nothing leaves the browser and nothing is analysed. */
export function CameraCheck({ available, actions, children }: { available: boolean; actions?: ReactNode; children: ReactNode }) {
  const video = useRef<HTMLVideoElement>(null), [stream, setStream] = useState<MediaStream | null>(null), [asking, setAsking] = useState(false), [problem, setProblem] = useState("");
  const gone = useRef(false);
  useEffect(() => { gone.current = false; return () => { gone.current = true; }; }, []);
  useEffect(() => {
    if (video.current) video.current.srcObject = stream;
    const ended = () => setStream(null);
    stream?.getVideoTracks()[0]?.addEventListener("ended", ended);
    return () => stream?.getTracks().forEach((t) => { t.removeEventListener("ended", ended); t.stop(); });
  }, [stream]);
  const open = async () => {
    setAsking(true); setProblem("");
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
      if (gone.current) s.getTracks().forEach((t) => t.stop()); else setStream(s);
    } catch (e) { const p = cameraProblem(e); if (!gone.current) setProblem(`${p.title}. ${p.detail}`); }
    if (!gone.current) setAsking(false);
  };
  return <div className={`camera-check${stream ? " camera-check--on" : ""}`}>
    {stream ? <video ref={video} className="camera-check__video" muted playsInline autoPlay aria-label="Camera preview, not analysed" /> : <div className="camera-check__text">{children}{problem && <p role="alert" className="camera-check__problem">{problem}</p>}</div>}
    {stream && <p className="camera-check__tag">Local preview. Not analysed, not sent anywhere.</p>}
    <div className="camera-check__bar">{actions}
      {available && <button type="button" disabled={asking} onClick={() => (stream ? setStream(null) : void open())}>{stream ? "Close preview" : asking ? "Waiting for permission" : "Check camera"}</button>}</div>
  </div>;
}
