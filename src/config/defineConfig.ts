import type { SsuConfigInput } from 'src/config/SsuConfig';

/** Identity helper that gives `ssu.config.ts` autocompletion and type checking. */
export function defineConfig(config: SsuConfigInput): SsuConfigInput {
  return config;
}
