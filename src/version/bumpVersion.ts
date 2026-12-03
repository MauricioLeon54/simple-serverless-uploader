import path from 'node:path';

import type { SsuConfig } from 'src/config/SsuConfig';
import { logInfo, logSuccess } from 'src/log/log';
import { cleanWorkingTreeStep, commandSteps, installSteps, inSyncWithUpstreamStep } from 'src/release/buildGuardSteps';
import type { CommandOptions } from 'src/release/CommandOptions';
import { runSteps } from 'src/release/runSteps';
import { Shell } from 'src/shell/Shell';
import type { VersionIncrement } from 'src/version/incrementSemanticVersion';
import { incrementSemanticVersion } from 'src/version/incrementSemanticVersion';
import { readVersion, writeVersion } from 'src/version/versionFile';

/** Runs the same guards and checks as a release, then commits and pushes the bumped version. */
export async function bumpVersion(config: SsuConfig, increment: VersionIncrement, options: CommandOptions): Promise<void> {
  const shell = new Shell(options.cwd, config.env);
  const versionFilePath = path.resolve(options.cwd, config.versionFile);
  const currentVersion = readVersion(versionFilePath);
  const nextVersion = incrementSemanticVersion(currentVersion, increment);

  logInfo(`${options.isDryRun ? 'Planning' : 'Bumping'} ${config.projectName} ${currentVersion} → ${nextVersion}`);
  await runSteps(
    [
      cleanWorkingTreeStep(shell),
      inSyncWithUpstreamStep(shell),
      ...installSteps(shell, config.install),
      ...commandSteps(shell, config.checks, { isSkippedWhenForced: true }),
      // A version bump has no stage, so required checks that need one (e.g. `env:check {stage}`) cannot run here.
      ...commandSteps(
        shell,
        config.requiredChecks.filter(command => !command.includes('{stage}')),
        { isSkippedWhenForced: false }
      ),
      { label: `write version ${nextVersion} to ${config.versionFile}`, run: () => writeVersion(versionFilePath, nextVersion) },
      { label: `git commit -m ${nextVersion} -- ${config.versionFile}`, run: () => void shell.git(['commit', '-m', nextVersion, '--', versionFilePath]) },
      { label: 'git push', run: () => void shell.git(['push']) },
    ],
    options
  );
  if (!options.isDryRun) logSuccess(`${config.projectName} is now ${nextVersion}`);
}
