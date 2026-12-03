import type { HookContext, SsuConfig } from 'src/config/SsuConfig';
import { currentGitBranch } from 'src/git/git';
import { logError, logInfo, logSuccess } from 'src/log/log';
import { buildReleaseSteps } from 'src/release/buildReleaseSteps';
import type { CommandOptions } from 'src/release/CommandOptions';
import { resolveReleaseTarget } from 'src/release/resolveReleaseTarget';
import { runSteps } from 'src/release/runSteps';
import { Shell } from 'src/shell/Shell';

export async function releaseStage(config: SsuConfig, request: { stage?: string; isFromBranch: boolean }, options: CommandOptions): Promise<void> {
  const shell = new Shell(options.cwd, config.env);
  const target = resolveReleaseTarget(config, { ...request, currentBranch: currentGitBranch(shell) });
  const context: HookContext = {
    projectName: config.projectName,
    stage: target.stage,
    isBranchPreview: target.isBranchPreview,
    isForced: options.isForced,
    isDryRun: options.isDryRun,
    extraArgs: options.extraArgs,
    cwd: options.cwd,
    run: command => shell.run(command),
    read: command => shell.read(command),
  };

  logInfo(`${options.isDryRun ? 'Planning' : 'Releasing'} ${config.projectName} to "${target.stage}"${target.isBranchPreview ? ' (branch preview)' : ''}`);
  const startedAt = Date.now();
  try {
    await runSteps(buildReleaseSteps(config, target, shell, context, options), options);
  } catch (error: unknown) {
    if (config.hooks.onFailure && !options.isDryRun) await notifyFailure(config, context, error);
    throw error;
  }
  if (options.isDryRun) logSuccess('Dry run finished; nothing was installed, built or deployed.');
  else logSuccess(`${config.projectName} released to "${target.stage}" in ${Math.round((Date.now() - startedAt) / 1000)}s`);
}

/** A failing failure-notifier must not hide the release error that triggered it. */
async function notifyFailure(config: SsuConfig, context: HookContext, error: unknown): Promise<void> {
  try {
    await config.hooks.onFailure?.(context, error);
  } catch (hookError: unknown) {
    logError(`hooks.onFailure threw: ${hookError instanceof Error ? hookError.message : String(hookError)}`);
  }
}
