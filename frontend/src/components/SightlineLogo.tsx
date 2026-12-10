import "../styles/logo.css";
import { INNER, LOGO_WIDTH, OUTER, WORDMARK } from "./logoArtwork";

export interface LogoProps {
  size?: "small" | "medium" | "large";
  variant?: "light" | "dark" | "mono"; // the background it sits on, or one colour
  className?: string;
}

export const logoClass = ({ size = "medium", variant = "light", className = "" }: LogoProps) =>
  ["logo", size !== "medium" && `logo--${size}`, variant !== "light" && `logo--${variant}`, className].filter(Boolean).join(" ");

export function SightlineLogo(props: LogoProps) {
  return (
    <svg className={logoClass(props)} viewBox={`0 0 ${LOGO_WIDTH} 64`} role="img" aria-label="SIGHTLINE">
      <path className="logo__road" d={OUTER} /><path className="logo__sight" d={INNER} /><path className="logo__word" d={WORDMARK} />
    </svg>
  );
}
