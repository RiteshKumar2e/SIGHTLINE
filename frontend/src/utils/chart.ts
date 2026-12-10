export const niceTop = (v: number, step: number) => Math.max(step, Math.ceil(v / step) * step);
export const ticks = (top: number, step: number) => Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
