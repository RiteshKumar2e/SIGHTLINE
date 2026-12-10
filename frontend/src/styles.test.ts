/// <reference types="vite/client" />
import { describe, expect, it } from "vitest";

const css = import.meta.glob<string>("./styles/*.css", { query: "?raw", import: "default", eager: true });
const pages = import.meta.glob<string>("./pages/*.tsx", { query: "?raw", import: "default", eager: true });
const tsx = { ...import.meta.glob<string>("./**/*.tsx", { query: "?raw", import: "default", eager: true }) };

const base = (p: string) => p.split("/").pop()!.replace(/\.\w+$/, "");
const kebab = (s: string) => s.replace(/(?!^)([A-Z])/g, "-$1").toLowerCase();
const classes = (text: string) => new Set([...text.replace(/url\([^)]*\)/g, "").matchAll(/\.(-?[a-z][\w-]*)/gi)].map((m) => m[1]));
const bare = (t: string) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{[^{}]*\}/g, "{}"); // selectors only
const ADJUST = ["responsive", "mobile-monitoring"]; // change shared classes by screen size
const pageSheets = Object.keys(pages).map((p) => kebab(base(p)));

describe("stylesheet architecture", () => {
  it("reads real stylesheet text", () => expect(Object.values(css).every((t) => t.includes("{"))).toBe(true));

  it.each(Object.keys(pages))("%s imports its own stylesheet and no other page's", (p) => {
    const own = kebab(base(p)), used = [...pages[p].matchAll(/styles\/([\w-]+)\.css/g)].map((m) => m[1]);
    expect(css[`./styles/${own}.css`]).toBeTruthy();
    expect(used).toContain(own);
    expect(used.filter((x) => x !== own && pageSheets.includes(x))).toEqual([]);
  });

  it.each(pageSheets)("%s.css only defines classes with its own prefix", (s) => {
    const wrong = [...classes(css[`./styles/${s}.css`])].filter((c) => c !== s && !c.startsWith(`${s}__`) && !c.startsWith(`${s}--`));
    expect(wrong).toEqual([]);
  });

  it.each(Object.keys(pages))("%s uses no class that belongs to another page", (p) => {
    const own = kebab(base(p)), names = [...pages[p].matchAll(/className="([^"]+)"/g)].flatMap((m) => m[1].split(" "));
    expect(names.filter((c) => pageSheets.some((s) => s !== own && (c.startsWith(`${s}__`) || c.startsWith(`${s}--`))))).toEqual([]);
  });

  it("has no inline styles and no !important", () => {
    expect(Object.keys(tsx).filter((f) => /\sstyle=\{/.test(tsx[f]))).toEqual([]);
    expect(Object.keys(css).filter((f) => css[f].includes("!important"))).toEqual([]);
  });

  it("uses only custom properties that variables.css defines", () => {
    const defined = new Set([...css["./styles/variables.css"].matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));
    const used = [...Object.values(css), ...Object.values(tsx)].flatMap((t) => [...t.matchAll(/var\((--[\w-]+)/g)].map((m) => m[1]));
    expect([...new Set(used)].filter((v) => !defined.has(v))).toEqual([]);
  });

  it("adjusts only existing classes in the responsive sheets", () => {
    const known = new Set(Object.entries(css).filter(([f]) => !ADJUST.includes(base(f))).flatMap(([, t]) => [...classes(bare(t))]));
    const named = Object.values(tsx).join(" ");
    for (const s of ADJUST) expect([...classes(bare(css[`./styles/${s}.css`]))].filter((c) => !known.has(c) && !named.includes(c))).toEqual([]);
  });

  it("has no class selector defined in two stylesheets", () => {
    const seen = new Map<string, string>(), twice: string[] = [];
    for (const [f, t] of Object.entries(css)) if (!ADJUST.includes(base(f))) for (const c of classes(bare(t))) {
      if (seen.has(c) && seen.get(c) !== f) twice.push(`${c}: ${seen.get(c)} and ${f}`);
      else seen.set(c, f);
    }
    expect(twice).toEqual([]);
  });
});
