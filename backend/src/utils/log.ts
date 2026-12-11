/**
 * Log lines with time, level and fields. SIGHTLINE_LOG=json writes one JSON object per line for a log collector.
 * Never log keys, tokens, cookies, pictures or positions.
 */
type Fields = Record<string, string | number | boolean | null | undefined>
let json = false
export const logAsJson = (on: boolean): void => { json = on }

const counts = new Map<string, number>()
/** Errors and warnings since the start, by message. */
export const logCounts = (): Record<string, number> => Object.fromEntries(counts)

function line(level: 'INFO' | 'WARN' | 'ERROR', text: string, fields: Fields = {}): string {
  const time = new Date().toISOString()
  if (level !== 'INFO' && (counts.has(text) || counts.size < 50)) counts.set(text, (counts.get(text) ?? 0) + 1)
  if (json) return JSON.stringify({ time, level, text, ...fields })
  return [`${time} ${level} ${text}`, ...Object.entries(fields).filter(([, v]) => v !== undefined).map(([k, v]) => `${k}=${String(v)}`)].join(' ')
}

export const log = {
  info: (text: string, fields?: Fields): void => console.log(line('INFO', text, fields)),
  warn: (text: string, fields?: Fields): void => console.warn(line('WARN', text, fields)),
  error: (text: string, e?: unknown, fields?: Fields): void => {
    const cause = e instanceof Error ? (e.stack ?? e.message) : e ? String(e) : ''
    console.error(json ? line('ERROR', text, { ...fields, cause }) : `${line('ERROR', text, fields)} ${cause}`)
  },
}
