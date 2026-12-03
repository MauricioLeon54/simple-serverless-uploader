import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import type { SsuConfig } from 'src/config/SsuConfig';
import { SsuError } from 'src/errors/SsuError';
import { logInfo, logSuccess } from 'src/log/log';
import { cleanWorkingTreeStep, commandSteps, installSteps, inSyncWithUpstreamStep } from 'src/release/buildGuardSteps';
import type { CommandOptions } from 'src/release/CommandOptions';
import { runSteps } from 'src/release/runSteps';
import { Shell } from 'src/shell/Shell';
import type { VersionIncrement } from 'src/version/incrementSemanticVersion';
import { incrementSemanticVersion } from 'src/version/incrementSemanticVersion';

/** Runs the same guards and checks as a release, then commits and pushes the bumped package.json version. */
export async function bumpVersion(config: SsuConfig, increment: VersionIncrement, options: CommandOptions): Promise<void> {
  const shell = new Shell(options.cwd, config.env);
  const packageJsonPath = path.join(options.cwd, 'package.json');
  const currentVersion = readPackageVersion(packageJsonPath);
  const nextVersion = incrementSemanticVersion(currentVersion, increment);

  logInfo(`${options.isDryRun ? 'Planning' : 'Bumping'} ${config.projectName} ${currentVersion} → ${nextVersion}`);
  await runSteps(
    [
      cleanWorkingTreeStep(shell),
      inSyncWithUpstreamStep(shell),
      ...installSteps(shell, config.install),
      ...commandSteps(shell, config.checks, { isSkippedWhenForced: true }),
      ...commandSteps(shell, config.requiredChecks, { isSkippedWhenForced: false }),
      { label: `write version ${nextVersion} to package.json`, run: () => writePackageVersion(packageJsonPath, nextVersion) },
      { label: `git commit -m ${nextVersion} -- package.json`, run: () => void shell.git(['commit', '-m', nextVersion, '--', 'package.json']) },
      { label: 'git push', run: () => void shell.git(['push']) },
    ],
    options
  );
  if (!options.isDryRun) logSuccess(`${config.projectName} is now ${nextVersion}`);
}

function readPackageVersion(packageJsonPath: string): string {
  const packageJson: unknown = JSON.parse(readFileSync(packageJsonPath, 'utf8'));
  if (typeof packageJson !== 'object' || packageJson === null || !('version' in packageJson) || typeof packageJson.version !== 'string') {
    throw new SsuError('package.json has no "version" string');
  }
  return packageJson.version;
}

/** Replaces only the version value so the file keeps its formatting and key order. */
function writePackageVersion(packageJsonPath: string, version: string): void {
  const content = readFileSync(packageJsonPath, 'utf8');
  const updated = content.replace(/("version"\s*:\s*")[^"]*(")/, `$1${version}$2`);
  writeFileSync(packageJsonPath, updated);
}
