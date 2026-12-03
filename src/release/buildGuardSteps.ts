import { SsuError } from 'src/errors/SsuError';
import { compareWithUpstream, hasUncommittedChanges } from 'src/git/git';
import type { Step } from 'src/release/Step';
import type { Shell } from 'src/shell/Shell';

export function cleanWorkingTreeStep(shell: Shell): Step {
  return {
    label: 'guard: working tree is clean',
    isReadOnly: true,
    isSkippedWhenForced: true,
    run() {
      if (hasUncommittedChanges(shell)) throw new SsuError('There are uncommitted changes; commit or stash them first');
    },
  };
}

export function inSyncWithUpstreamStep(shell: Shell): Step {
  return {
    label: 'guard: branch is in sync with its upstream',
    isReadOnly: true,
    isSkippedWhenForced: true,
    run() {
      const { ahead, behind } = compareWithUpstream(shell);
      if (ahead > 0 || behind > 0) throw new SsuError(`Branch is ${ahead} commit(s) ahead and ${behind} behind its upstream; pull and push first`);
    },
  };
}

/** Installs dependencies, then fails if the install changed tracked files (usually an out-of-date lockfile). */
export function installSteps(shell: Shell, installCommand: string | undefined): Array<Step> {
  if (!installCommand) return [];
  return [
    { label: installCommand, run: () => shell.run(installCommand) },
    {
      label: 'guard: install changed no files',
      isSkippedWhenForced: true,
      run() {
        if (hasUncommittedChanges(shell)) throw new SsuError(`"${installCommand}" changed tracked files (out-of-date lockfile?); commit them first`);
      },
    },
  ];
}

export function commandSteps(shell: Shell, commands: Array<string>, options: { isSkippedWhenForced: boolean }): Array<Step> {
  return commands.map(command => ({ label: command, isSkippedWhenForced: options.isSkippedWhenForced, run: () => shell.run(command) }));
}
