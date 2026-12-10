import { api } from "../services/api";
import { Icon } from "./Icon";

const FORMATS = [["pdf", "PDF report"], ["html", "Web page"], ["csv", "CSV"], ["json", "JSON"]] as const;

/** The PDF is the report to read. The other formats carry every frame. */
export const ExportLinks = ({ id }: { id: string }) => <>{FORMATS.map(([f, name]) =>
  <a key={f} className={`button${f === "pdf" ? " button--primary" : ""}`} href={api.reportUrl(id, f)} download>{f === "pdf" && <Icon name="download" size={16} />}{name}</a>)}</>;
