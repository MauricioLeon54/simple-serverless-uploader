import { SsuError } from 'src/errors/SsuError';
import type { Shell } from 'src/shell/Shell';

export function currentGitBranch(shell: Shell): string {
  const branch = shell.git(['rev-parse', '--abbrev-ref', 'HEAD'], { quiet: true });
  if (branch === 'HEAD') throw new SsuError('HEAD is detached; check out a branch first');
  return branch;
}

export function hasUncommittedChanges(shell: Shell): boolean {
  return shell.git(['status', '--porcelain'], { quiet: true }).length > 0;
}

export function localBranchExists(shell: Shell, branch: string): boolean {
  try {
    shell.git(['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`], { quiet: true });
    return true;
  } catch {
    return false;
  }
}

/** Commits on `ref` that are not on `baseRef`. */
export function countCommitsAhead(shell: Shell, ref: string, baseRef: string): number {
  return Number(shell.git(['rev-list', '--count', `${baseRef}..${ref}`], { quiet: true }));
}

/** Fetches the upstream and reports how far the current branch diverges from it. */
export function compareWithUpstream(shell: Shell): { ahead: number; behind: number } {
  let upstream: string;
  try {
    upstream = shell.git(['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}'], { quiet: true });
  } catch (error: unknown) {
    throw new SsuError('The current branch has no upstream; push it with "git push -u" first', { cause: error });
  }
  shell.git(['fetch', '--quiet', upstream.split('/')[0]], { quiet: true });
  const [ahead, behind] = shell.git(['rev-list', '--left-right', '--count', 'HEAD...@{u}'], { quiet: true }).split(/\s+/).map(Number);
  return { ahead, behind };
}
