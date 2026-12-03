import type { SsuConfig } from 'src/config/SsuConfig';
import { SsuConfigSchema } from 'src/config/SsuConfig';
import { SsuError } from 'src/errors/SsuError';
import { z } from 'zod';

export function parseConfig(value: unknown, source: string): SsuConfig {
  const result = SsuConfigSchema.safeParse(value);
  if (!result.success) throw new SsuError(`Invalid config in ${source}:\n${z.prettifyError(result.error)}`);
  return result.data;
}
