import { existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { parseConfig } from 'src/config/parseConfig';
import type { SsuConfig } from 'src/config/SsuConfig';
import { SsuError } from 'src/errors/SsuError';
import { tsImport } from 'tsx/esm/api';

export const CONFIG_FILE_NAMES = ['ssu.config.ts', 'ssu.config.mts', 'ssu.config.js', 'ssu.config.mjs', 'ssu.config.cjs'] as const;

/**
 * Loads the project's config through tsx so a TypeScript config (and the repo modules its hooks import,
 * including tsconfig path aliases) works without a build step. A missing or invalid config is an error:
 * deploying with guessed defaults is worse than not deploying.
 */
export async function loadConfig(options: { cwd: string; tsconfig?: string }): Promise<SsuConfig> {
  const fileName = CONFIG_FILE_NAMES.find(name => existsSync(path.join(options.cwd, name)));
  if (!fileName) throw new SsuError(`No config file found in ${options.cwd}. Create one with "ssu init" (looked for ${CONFIG_FILE_NAMES.join(', ')}).`);

  const filePath = path.join(options.cwd, fileName);
  const tsconfig = options.tsconfig ? path.resolve(options.cwd, options.tsconfig) : undefined;
  if (tsconfig && !existsSync(tsconfig)) throw new SsuError(`tsconfig "${options.tsconfig}" does not exist`);

  let configModule: unknown;
  // tsx applies `tsconfig` to ESM imports only; a CommonJS config resolves aliases through this variable. It is
  // restored afterwards so the commands ssu runs later do not inherit it.
  const previousTsconfigPath = process.env.TSX_TSCONFIG_PATH;
  if (tsconfig) process.env.TSX_TSCONFIG_PATH = tsconfig;
  try {
    configModule = await tsImport(pathToFileURL(filePath).href, { parentURL: pathToFileURL(filePath).href, tsconfig });
  } catch (error: unknown) {
    throw new SsuError(`Could not load ${fileName}: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
  } finally {
    if (previousTsconfigPath === undefined) delete process.env.TSX_TSCONFIG_PATH;
    else process.env.TSX_TSCONFIG_PATH = previousTsconfigPath;
  }

  // A CJS config imported as ESM nests module.exports under default; an ESM config from a CJS project can nest it twice.
  const exported = unwrapDefault(unwrapDefault(configModule));
  return parseConfig(exported, fileName);
}

function unwrapDefault(value: unknown): unknown {
  if (typeof value === 'object' && value !== null && 'default' in value) return value.default;
  return value;
}
