import "../styles/logo.css";
import { logoClass, type LogoProps } from "./SightlineLogo";
import { INNER, OUTER } from "./logoArtwork";

/** Symbol only. Decorative: pair it with text that names the product. */
export function SightlineSymbol(props: LogoProps) {
  return (
    <svg className={logoClass(props)} viewBox="0 0 64 64" aria-hidden="true">
      <path className="logo__road" d={OUTER} /><path className="logo__sight" d={INNER} />
    </svg>
  );
}
