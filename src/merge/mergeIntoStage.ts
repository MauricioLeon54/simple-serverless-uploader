import type { SsuConfig } from 'src/config/SsuConfig';
import { SsuError } from 'src/errors/SsuError';
import { countCommitsAhead, currentGitBranch, localBranchExists } from 'src/git/git';
import { logInfo, logSuccess, logWarning } from 'src/log/log';
import { cleanWorkingTreeStep } from 'src/release/buildGuardSteps';
import type { CommandOptions } from 'src/release/CommandOptions';
import { confirmStage } from 'src/release/confirmStage';
import { releaseStage } from 'src/release/releaseStage';
import { runSteps } from 'src/release/runSteps';
import type { Step } from 'src/release/Step';
import { Shell } from 'src/shell/Shell';

/**
 * Merges the current branch into a stage's branch, pushes it and (optionally) releases that stage, then
 * returns to the original branch. The stage branch is rebuilt from origin, but only after proving that it
 * holds no local-only commits, so nothing unpushed is ever discarded.
 */
export async function mergeIntoStage(config: SsuConfig, request: { stage: string; withRelease: boolean }, options: CommandOptions): Promise<void> {
  const stage = request.stage.toLowerCase();
  if (!Object.hasOwn(config.stages, stage)) throw new SsuError(`Unknown stage "${stage}"; expected one of: ${Object.keys(config.stages).join(', ')}`);

  const stageConfig = config.stages[stage];
  const targetBranch = stageConfig.branch ?? stage;
  const shell = new Shell(options.cwd, config.env);
  const sourceBranch = currentGitBranch(shell);
  if (sourceBranch === targetBranch) throw new SsuError(`Already on ${targetBranch}; check out the branch you want to merge into it`);

  const steps: Array<Step> = [];
  if (stageConfig.protected && !options.isConfirmed) steps.push({ label: `confirm merge into "${stage}"`, run: () => confirmStage(config.projectName, stage) });
  steps.push(
    { ...cleanWorkingTreeStep(shell), isSkippedWhenForced: false },
    { label: `git fetch origin ${targetBranch}`, isReadOnly: true, run: () => void shell.git(['fetch', 'origin', targetBranch]) },
    {
      label: `guard: local ${targetBranch} has no unpushed commits`,
      isReadOnly: true,
      run() {
        if (!localBranchExists(shell, targetBranch)) return;
        const unpushed = countCommitsAhead(shell, targetBranch, `origin/${targetBranch}`);
        if (unpushed > 0) throw new SsuError(`Local ${targetBranch} has ${unpushed} commit(s) not on origin/${targetBranch}; push or drop them before merging`);
      },
    },
    { label: `git checkout -B ${targetBranch} origin/${targetBranch}`, run: () => void shell.git(['checkout', '-B', targetBranch, `origin/${targetBranch}`]) },
    { label: `git merge --no-edit ${sourceBranch}`, run: () => void shell.git(['merge', '--no-edit', sourceBranch]) },
    { label: `git push origin ${targetBranch}`, run: () => void shell.git(['push', 'origin', targetBranch]) }
  );

  logInfo(`${options.isDryRun ? 'Planning merge of' : 'Merging'} ${sourceBranch} into ${targetBranch}`);
  try {
    await runSteps(steps, { isDryRun: options.isDryRun, isForced: false });
    if (request.withRelease) await releaseStage(config, { stage, isFromBranch: false }, { ...options, isConfirmed: true }); // the merge already confirmed this stage
  } finally {
    returnToBranch(shell, sourceBranch);
  }
  if (!options.isDryRun) logSuccess(`${sourceBranch} merged into ${targetBranch}${request.withRelease ? ` and released to "${stage}"` : ''}`);
}

function returnToBranch(shell: Shell, branch: string): void {
  if (currentGitBranch(shell) === branch) return;
  try {
    shell.git(['checkout', branch]);
  } catch {
    logWarning(`Still on ${currentGitBranch(shell)}: resolve or abort the merge ("git merge --abort"), then "git checkout ${branch}"`);
  }
}
