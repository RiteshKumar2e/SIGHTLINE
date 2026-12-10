import "../styles/risk-mark.css";
import type { Risk } from "../types";
import { RISK } from "../utils/format";

export function RiskMark({ risk }: { risk: Risk }) {
  return <span className={`risk-mark risk-mark--${risk}`}><i className="risk-mark__shape" aria-hidden="true" />{RISK[risk].label}</span>;
}

export function Verdict({ risk, text }: { risk: Risk; text: string }) {
  return <div className={`verdict verdict--${risk}`} role="status"><RiskMark risk={risk} /><p className="verdict__text">{text}</p></div>;
}
