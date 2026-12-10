import "../styles/charts.css";
import { num } from "../utils/format";

export function Bars({ data }: { data: [string, number][] }) {
  const max = Math.max(...data.map((d) => d[1]), 1e-9);
  return <table><tbody>{data.map(([k, v]) => <tr key={k}><td>{k}</td>
    <td className="bars__plot"><svg viewBox="0 0 100 12" preserveAspectRatio="none" aria-hidden="true"><rect width={Math.max((v / max) * 100, 1)} height="12" fill="var(--teal)" /></svg></td>
    <td className="u-num">{num(v)}</td></tr>)}</tbody></table>;
}
