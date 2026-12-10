import { useCallback, useSyncExternalStore } from "react";

/** Phones in either orientation. Matches the breakpoint used in responsive.css. */
export const PHONE = "(max-width: 820px), (max-height: 500px)";

export function useMedia(query: string): boolean {
  const subscribe = useCallback((f: () => void) => {
    const m = window.matchMedia(query);
    m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, [query]);
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches);
}
