import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { SsuError } from 'src/errors/SsuError';

/** package.json's "version" value; in any other file (e.g. `export const APP_VERSION = '1.2.3'`), the first MAJOR.MINOR.PATCH. */
function versionPatternFor(filePath: string): RegExp {
  return path.basename(filePath) === 'package.json' ? /("version"\s*:\s*")(\d+\.\d+\.\d+)(")/ : /()(\d+\.\d+\.\d+)()/;
}

export function readVersion(filePath: string): string {
  const match = versionPatternFor(filePath).exec(readFile(filePath));
  if (!match) throw new SsuError(`No MAJOR.MINOR.PATCH version found in ${filePath}`);
  return match[2];
}

/** Replaces only the version so the file keeps its formatting. */
export function writeVersion(filePath: string, version: string): void {
  writeFileSync(filePath, readFile(filePath).replace(versionPatternFor(filePath), `$1${version}$3`));
}

function readFile(filePath: string): string {
  try {
    return readFileSync(filePath, 'utf8');
  } catch (error: unknown) {
    throw new SsuError(`Cannot read version file ${filePath}`, { cause: error });
  }
}
