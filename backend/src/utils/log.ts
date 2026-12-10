/** Console log with time and level. Never log keys, cookies or pictures. */
const line = (level: string, text: string): string => `${new Date().toISOString()} ${level} ${text}`

export const log = {
  info: (text: string): void => console.log(line('INFO', text)),
  warn: (text: string): void => console.warn(line('WARN', text)),
  error: (text: string, e?: unknown): void => console.error(line('ERROR', text), e instanceof Error ? (e.stack ?? e.message) : (e ?? '')),
}
