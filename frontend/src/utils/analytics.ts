export type ConsentChoice = "essential" | "all";

const CONSENT_KEY = "sightline:cookie-consent";
const VIEWS_KEY = "sightline:analytics-views";

export function getConsent(): ConsentChoice | null {
  try {
    const v = localStorage.getItem(CONSENT_KEY);
    return v === "essential" || v === "all" ? v : null;
  } catch {
    return null;
  }
}

export function setConsent(choice: ConsentChoice): void {
  try {
    localStorage.setItem(CONSENT_KEY, choice);
  } catch { /* ignore storage errors */ }
}

/** Privacy-first local page-view counter; only records when user explicitly opts in. */
export function trackPageView(pathname: string): void {
  if (getConsent() !== "all") return;
  try {
    const raw = localStorage.getItem(VIEWS_KEY);
    const counts: Record<string, number> = raw ? JSON.parse(raw) : {};
    counts[pathname] = (counts[pathname] ?? 0) + 1;
    localStorage.setItem(VIEWS_KEY, JSON.stringify(counts));
  } catch { /* ignore */ }
}
