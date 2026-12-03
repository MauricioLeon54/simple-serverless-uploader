import { execFileSync, execSync } from 'node:child_process';

import { SsuError } from 'src/errors/SsuError';
import { logCommand } from 'src/log/log';

/**
 * Runs commands in one directory with one environment. Config commands go through the shell (they are
 * written by the project); git commands go through execFile so branch names are never shell-parsed.
 */
export class Shell {
  private readonly env: typeof process.env;

  constructor(
    readonly cwd: string,
    extraEnv: Record<string, string> = {}
  ) {
    this.env = { ...process.env, ...extraEnv };
  }

  /** Streams output to the terminal; throws when the command exits non-zero. */
  run(command: string): void {
    logCommand(command);
    try {
      execSync(command, { cwd: this.cwd, env: this.env, stdio: 'inherit' });
    } catch (error: unknown) {
      throw new SsuError(`Command failed: ${command}`, { cause: error });
    }
  }

  /** Returns trimmed stdout; throws when the command exits non-zero. */
  read(command: string): string {
    try {
      return execSync(command, { cwd: this.cwd, env: this.env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
    } catch (error: unknown) {
      throw new SsuError(`Command failed: ${command}`, { cause: error });
    }
  }

  git(args: Array<string>, options: { quiet?: boolean } = {}): string {
    if (!options.quiet) logCommand(`git ${args.join(' ')}`);
    try {
      return execFileSync('git', args, { cwd: this.cwd, env: this.env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
    } catch (error: unknown) {
      const stderr = typeof error === 'object' && error !== null && 'stderr' in error ? String(error.stderr).trim() : '';
      throw new SsuError(`git ${args.join(' ')} failed${stderr ? `: ${stderr}` : ''}`, { cause: error });
    }
  }
}
