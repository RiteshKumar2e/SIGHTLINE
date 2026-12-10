import type { ReactNode } from "react";
import "../styles/page-header.css";

export function PageHeader({ title, intro, children }: { title: string; intro?: string; children?: ReactNode }) {
  return <header className="page-header"><div><h1>{title}</h1>{intro && <p className="page-header__intro">{intro}</p>}</div>{children}</header>;
}
