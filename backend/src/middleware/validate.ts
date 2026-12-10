/** Request validation with readable messages. */
import type { z } from 'zod'
import { HttpError } from '../utils/errors.js'

/** One sentence per problem, naming the field. */
export const issuesText = (e: z.ZodError): string =>
  e.issues.map((i) => `${i.path.length ? `${i.path.map(String).join(' ').replaceAll('_', ' ')}: ` : ''}${i.message}`).join('. ')

export function parse<S extends z.ZodType>(schema: S, value: unknown): z.output<S> {
  const r = schema.safeParse(value)
  if (!r.success) throw new HttpError(422, issuesText(r.error))
  return r.data
}
