/** An expected failure (bad config, failed guard, failed command): the CLI prints its message without a stack trace. */
export class SsuError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'SsuError';
  }
}
