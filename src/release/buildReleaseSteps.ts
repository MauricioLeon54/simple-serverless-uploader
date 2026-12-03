import type { HookContext, SsuConfig } from 'src/config/SsuConfig';
import { SsuError } from 'src/errors/SsuError';
import { currentGitBranch } from 'src/git/git';
import { logWarning } from 'src/log/log';
import { cleanWorkingTreeStep, commandSteps, installSteps, inSyncWithUpstreamStep } from 'src/release/buildGuardSteps';
import type { CommandOptions } from 'src/release/CommandOptions';
import { confirmStage } from 'src/release/confirmStage';
import { expandStage } from 'src/release/expandStage';
import { formatReleaseTag } from 'src/release/formatReleaseTag';
import type { ReleaseTarget } from 'src/release/resolveReleaseTarget';
import type { Step } from 'src/release/Step';
import type { Shell } from 'src/shell/Shell';

/**
 * The release workflow in order: validate → confirm → git guards → install → checks → build → deploy → tag.
 * Building the list up front is what makes `--dry-run` able to show every step without running it.
 */
export function buildReleaseSteps(config: SsuConfig, target: ReleaseTarget, shell: Shell, context: HookContext, options: CommandOptions): Array<Step> {
  const { stage, stageConfig } = target;
  const expand = (command: string): string => expandStage(command, stage);
  const build = stageConfig.build ?? config.build;
  const deploy = stageConfig.deploy ?? config.deploy;
  const { hooks } = config;

  const steps: Array<Step> = [];
  if (hooks.validate) steps.push({ label: 'hook: validate', isReadOnly: true, run: () => hooks.validate?.(context) });
  if (stageConfig.protected && !options.isConfirmed) steps.push({ label: `confirm release to "${stage}"`, run: () => confirmStage(config.projectName, stage) });
  if (stageConfig.protected) {
    steps.push({
      label: `guard: releasing from ${config.mainBranch}`,
      isReadOnly: true,
      isSkippedWhenForced: true,
      run() {
        const branch = currentGitBranch(shell);
        if (branch !== config.mainBranch) throw new SsuError(`"${stage}" only releases from ${config.mainBranch} (current branch: ${branch})`);
      },
    });
  }
  steps.push(cleanWorkingTreeStep(shell), inSyncWithUpstreamStep(shell));
  steps.push(...installSteps(shell, config.install && expand(config.install)));
  steps.push(...commandSteps(shell, config.checks.map(expand), { isSkippedWhenForced: true }));
  steps.push(...commandSteps(shell, (stageConfig.requiredChecks ?? config.requiredChecks).map(expand), { isSkippedWhenForced: false }));
  if (build) steps.push(...commandSteps(shell, [expand(build)], { isSkippedWhenForced: false }));
  if (hooks.beforeDeploy) steps.push({ label: 'hook: beforeDeploy', run: () => hooks.beforeDeploy?.(context) });
  steps.push(...commandSteps(shell, [expand(deploy)], { isSkippedWhenForced: false }));
  if (config.tag) steps.push(tagStep(shell, stage, config.tag.timeZone));
  if (hooks.afterDeploy) steps.push({ label: 'hook: afterDeploy', run: () => hooks.afterDeploy?.(context) });
  return steps;
}

/** Best effort: the deploy already succeeded, so a tag that cannot be pushed is a warning, not a failed release. */
function tagStep(shell: Shell, stage: string, timeZone: string): Step {
  return {
    label: `tag ${stage}-<date> and push it`,
    run() {
      const tag = formatReleaseTag(stage, new Date(), timeZone);
      try {
        shell.git(['tag', '-f', tag]);
        shell.git(['push', 'origin', `refs/tags/${tag}`]);
      } catch (error: unknown) {
        logWarning(`Deploy succeeded but tag ${tag} was not pushed: ${error instanceof Error ? error.message : String(error)}`);
      }
    },
  };
}
