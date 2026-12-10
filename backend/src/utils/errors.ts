/** An expected failure with an HTTP status. The message is shown to the user. */
export class HttpError extends Error {
  constructor(readonly status: number, message: string) { super(message) }
}
