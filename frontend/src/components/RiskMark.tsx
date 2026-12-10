import "../styles/risk-mark.css";
import type { Risk, Severity } from "../types";
import { RISK, SEVERITY } from "../utils/format";

type Level = Risk | "notice";
const FILLED = { fill: "currentColor" }, LINE = { fill: "none", stroke: "currentColor", strokeWidth: 2 };
const SHAPES: Record<Level, React.ReactNode> = {
  low: <circle cx="7" cy="7" r="5.5" {...FILLED} />,
  moderate: <path d="M7 1.5l6 11H1z" {...LINE} />,
  high: <path d="M7 .8l7 12.4H0z" {...FILLED} />,
  critical: <path d="M4.1 0h5.8L14 4.1v5.8L9.9 14H4.1L0 9.9V4.1z" {...FILLED} />,
  insufficient: <circle cx="7" cy="7" r="5.5" {...LINE} strokeDasharray="3 2.4" />,
  notice: <circle cx="7" cy="7" r="5" {...LINE} />,
};

const Mark = ({ level, label }: { level: Level; label: string }) =>
  <span className={`risk-mark risk-mark--${level}`}><svg className="risk-mark__shape" viewBox="0 0 14 14" aria-hidden="true">{SHAPES[level]}</svg>{label}</span>;

export const RiskMark = ({ risk }: { risk: Risk }) => <Mark level={risk} label={RISK[risk].label} />;

const LEVEL: Record<Severity, Level> = { notice: "notice", caution: "moderate", warning: "high", critical: "critical" };
export const SeverityMark = ({ severity }: { severity: Severity }) => <Mark level={LEVEL[severity]} label={SEVERITY[severity]} />;

export function Verdict({ risk, text }: { risk: Risk; text: string }) {
  return <div className={`verdict verdict--${risk}`} role="status"><RiskMark risk={risk} /><p className="verdict__text">{text}</p></div>;
}
