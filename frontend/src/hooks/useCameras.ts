import { useEffect, useState } from "react";

/** How many cameras this browser can offer. Null while unknown, -1 when the page may not use cameras at all. */
export function useCameras(): number | null {
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    const media = navigator.mediaDevices;
    if (!media?.enumerateDevices) { setCount(-1); return; }
    const look = () => { media.enumerateDevices().then((d) => setCount(d.filter((x) => x.kind === "videoinput").length), () => setCount(null)); };
    look();
    media.addEventListener("devicechange", look);
    return () => media.removeEventListener("devicechange", look);
  }, []);
  return count;
}
