/** Drawn for SIGHTLINE on a 20-unit grid: square caps, 1.6 stroke. Always paired with a text label or a hidden name. */
const PATHS = {
  overview: "M3 17V9l7-6 7 6v8M3 17h14M8 17v-5h4v5",
  live: "M2.5 6h11v9h-11zM13.5 9l4-2v7l-4-2M6 10.5h4",
  video: "M3 4h14v12H3zM3 12.5h14M7 12.5V16M8 7l4 2.2L8 11.2z",
  speed: "M3.2 15a7.6 7.6 0 1 1 13.6 0M10 12.5l3.2-4.2M10 6V4.2M4.2 11H2.8M17.2 11h-1.4",
  risk: "M10 3l7.5 13.5h-15zM10 8v4M10 14v.4",
  geometry: "M4 17C4 9 8 9 8 3M16 17c0-6-4-7-4-14M10 16v-2.5M9.8 10.5V8",
  reports: "M5 2.5h7l3 3v12H5zM12 2.5v3h3M7.5 9.5h5M7.5 12h5M7.5 14.5h3",
  settings: "M3 6h8M15 6h2M3 14h2M9 14h8M13 4v4M7 12v4",
  about: "M10 17.5a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15zM10 9.2v4.6M10 6.2v.6",
  more: "M3 5h14M3 10h14M3 15h14",
  collapse: "M3 4h14v12H3zM7.5 4v12M13 8l-2 2 2 2",
  expand: "M3 4h14v12H3zM7.5 4v12M11 8l2 2-2 2",
  play: "M6 4l10 6-10 6z",
  pause: "M6.5 4v12M13.5 4v12",
  stop: "M5 5h10v10H5z",
  flip: "M4 8V5h3M16 12v3h-3M4.5 5.5A7 7 0 0 1 16.6 8M15.5 14.5A7 7 0 0 1 3.4 12",
  close: "M5 5l10 10M15 5L5 15",
  trash: "M3.5 5.5h13M8 5.5V3h4v2.5M5.5 5.5l.8 11.5h7.4l.8-11.5",
  download: "M10 3v9M6.5 8.5L10 12l3.5-3.5M3.5 16.5h13",
} as const;
export type IconName = keyof typeof PATHS;

export const Icon = ({ name, size = 20 }: { name: IconName; size?: number }) =>
  <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="square" strokeLinejoin="miter" aria-hidden="true"><path d={PATHS[name]} /></svg>;
