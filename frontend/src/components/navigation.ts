import type { IconName } from "./Icon";

type Group = "Monitor" | "Analyse" | "Records" | "System";
export interface Destination { to: string; label: string; icon: IconName; group: Group; phone?: boolean }

export const DESTINATIONS: Destination[] = [
  { to: "/", label: "Overview", icon: "overview", group: "Monitor", phone: true },
  { to: "/live", label: "Live Monitoring", icon: "live", group: "Monitor", phone: true },
  { to: "/inspect", label: "Video Inspection", icon: "video", group: "Monitor" },
  { to: "/safe-speed", label: "Safe Speed", icon: "speed", group: "Analyse", phone: true },
  { to: "/risk", label: "Risk Analysis", icon: "risk", group: "Analyse", phone: true },
  { to: "/geometry", label: "Road Geometry", icon: "geometry", group: "Analyse" },
  { to: "/reports", label: "Reports", icon: "reports", group: "Records" },
  { to: "/settings", label: "Settings", icon: "settings", group: "System" },
  { to: "/about", label: "About", icon: "about", group: "System" },
];
export const GROUPS = [...new Set(DESTINATIONS.map((d) => d.group))];

export const currentDestination = (path: string) =>
  DESTINATIONS.find((d) => d.to !== "/" && (path === d.to || path.startsWith(`${d.to}/`))) ?? (path === "/" ? DESTINATIONS[0] : undefined);
