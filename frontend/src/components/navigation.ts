import type { IconName } from "./Icon";

export interface Destination { to: string; label: string; icon: IconName; phone?: boolean }

export const DESTINATIONS: Destination[] = [
  { to: "/", label: "Overview", icon: "overview", phone: true },
  { to: "/live", label: "Live Monitoring", icon: "live", phone: true },
  { to: "/inspect", label: "Video Inspection", icon: "video" },
  { to: "/safe-speed", label: "Safe Speed", icon: "speed", phone: true },
  { to: "/risk", label: "Risk Analysis", icon: "risk", phone: true },
  { to: "/geometry", label: "Road Geometry", icon: "geometry" },
  { to: "/reports", label: "Reports", icon: "reports" },
  { to: "/settings", label: "Settings", icon: "settings" },
  { to: "/about", label: "About", icon: "about" },
];

export const currentDestination = (path: string) =>
  DESTINATIONS.find((d) => d.to !== "/" && (path === d.to || path.startsWith(`${d.to}/`))) ?? (path === "/" ? DESTINATIONS[0] : undefined);
