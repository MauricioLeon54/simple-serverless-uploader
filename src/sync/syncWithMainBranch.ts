import type { SsuConfig } from 'src/config/SsuConfig';
import { SsuError } from 'src/errors/SsuError';
import { currentGitBranch } from 'src/git/git';
import { logInfo, logSuccess } from 'src/log/log';
import { cleanWorkingTreeStep } from 'src/release/buildGuardSteps';
import type { CommandOptions } from 'src/release/CommandOptions';
import { runSteps } from 'src/release/runSteps';
import { Shell } from 'src/shell/Shell';

/** Merges the latest remote main branch into the current branch and pushes it. */
export async function syncWithMainBranch(config: SsuConfig, options: CommandOptions): Promise<void> {
  const shell = new Shell(options.cwd, config.env);
  const branch = currentGitBranch(shell);
  const { mainBranch } = config;
  if (branch === mainBranch) throw new SsuError(`Already on ${mainBranch}; check out the branch to sync`);

  logInfo(`${options.isDryRun ? 'Planning sync of' : 'Syncing'} ${branch} with origin/${mainBranch}`);
  await runSteps(
    [
      { ...cleanWorkingTreeStep(shell), isSkippedWhenForced: false },
      { label: `git fetch origin ${mainBranch}`, isReadOnly: true, run: () => void shell.git(['fetch', 'origin', mainBranch]) },
      { label: `git merge --no-edit origin/${mainBranch}`, run: () => void shell.git(['merge', '--no-edit', `origin/${mainBranch}`]) },
      { label: `git push origin ${branch}`, run: () => void shell.git(['push', 'origin', branch]) },
    ],
    { isDryRun: options.isDryRun, isForced: false }
  );
  if (!options.isDryRun) logSuccess(`${branch} is up to date with origin/${mainBranch}`);
}
