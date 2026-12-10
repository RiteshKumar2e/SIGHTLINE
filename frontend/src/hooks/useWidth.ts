import { useCallback, useRef, useState } from "react";

/** Measured width of an element, so charts can draw text at its true size on any screen. */
export function useWidth(fallback = 720): [(el: Element | null) => void, number] {
  const [width, setWidth] = useState(fallback);
  const watch = useRef<ResizeObserver | null>(null);
  const ref = useCallback((el: Element | null) => {
    watch.current?.disconnect();
    if (!el) return;
    watch.current = new ResizeObserver(([e]) => { if (e.contentRect.width > 0) setWidth(Math.round(e.contentRect.width)); });
    watch.current.observe(el);
  }, []);
  return [ref, width];
}
