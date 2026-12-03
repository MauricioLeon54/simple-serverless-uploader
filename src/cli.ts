#!/usr/bin/env node
import { version } from 'app/package.json';
import { Argument, Command } from 'commander';
import { initConfig } from 'src/config/initConfig';
import { loadConfig } from 'src/config/loadConfig';
import type { SsuConfig } from 'src/config/SsuConfig';
import { SsuError } from 'src/errors/SsuError';
import { logError } from 'src/log/log';
import { mergeIntoStage } from 'src/merge/mergeIntoStage';
import type { CommandOptions } from 'src/release/CommandOptions';
import { releaseStage } from 'src/release/releaseStage';
import { syncWithMainBranch } from 'src/sync/syncWithMainBranch';
import { bumpVersion } from 'src/version/bumpVersion';
import type { VersionIncrement } from 'src/version/incrementSemanticVersion';
import { VersionIncrements } from 'src/version/incrementSemanticVersion';

type GlobalOptions = { force?: boolean; yes?: boolean; dryRun?: boolean; tsconfig?: string };

const program = new Command()
  .name('ssu')
  .description('Release, merge and version commands shared across projects, driven by ssu.config.ts')
  .version(version)
  .option('-f, --force', 'skip git guards and skippable checks (emergencies only)')
  .option('-y, --yes', 'confirm protected stages without the typed prompt')
  .option('--dry-run', 'run validation and git guards, print the remaining steps without running them')
  .option('--tsconfig <path>', 'tsconfig used to load ssu.config.ts (for its path aliases)');

program
  .command('release')
  .description('install, check, build, deploy and tag a stage; unknown flags are passed to hooks')
  .argument('[stage]', 'stage to release; defaults to the stage whose branch is checked out')
  .option('--from-branch', 'deploy the current branch to a preview stage named after it')
  .allowUnknownOption()
  .action(async (_stage: unknown, commandOptions: { fromBranch?: boolean }, command: Command) => {
    const { config, options } = await prepare(command);
    await releaseStage(config, { stage: positionalArgs(command)[0], isFromBranch: Boolean(commandOptions.fromBranch) }, options);
  });

program
  .command('merge')
  .description('merge the current branch into a stage branch, push it, and come back')
  .argument('<stage>', 'stage whose branch receives the merge')
  .option('--release', 'release the stage after merging')
  .allowUnknownOption()
  .action(async (_stage: unknown, commandOptions: { release?: boolean }, command: Command) => {
    const { config, options } = await prepare(command);
    const [stage] = positionalArgs(command);
    if (!stage) throw new SsuError("missing required argument 'stage'");
    await mergeIntoStage(config, { stage, withRelease: Boolean(commandOptions.release) }, options);
  });

program
  .command('sync')
  .description('merge the latest origin main branch into the current branch and push it')
  .action(async (_commandOptions: unknown, command: Command) => {
    const { config, options } = await prepare(command);
    await syncWithMainBranch(config, options);
  });

program
  .command('version')
  .description('run the checks, then commit and push the next package.json version')
  .addArgument(new Argument('<increment>', 'part of the version to increment').choices(Object.values(VersionIncrements)))
  .action(async (increment: VersionIncrement, _commandOptions: unknown, command: Command) => {
    const { config, options } = await prepare(command);
    await bumpVersion(config, increment, options);
  });

program
  .command('init')
  .description('create an ssu.config.ts in the current directory')
  .action(() => initConfig(process.cwd()));

async function prepare(command: Command): Promise<{ config: SsuConfig; options: CommandOptions }> {
  const globalOptions = program.opts<GlobalOptions>();
  const cwd = process.cwd();
  const config = await loadConfig({ cwd, tsconfig: globalOptions.tsconfig });
  const options: CommandOptions = {
    cwd,
    isForced: Boolean(globalOptions.force),
    isDryRun: Boolean(globalOptions.dryRun),
    isConfirmed: Boolean(globalOptions.yes),
    extraArgs: command.args.filter(isFlag),
  };
  return { config, options };
}

/**
 * With allowUnknownOption, flags ssu does not know stay in command.args (and commander may bind one to a
 * positional), so positionals are re-read here. Pass-through flags must be boolean or `--key=value`.
 */
function positionalArgs(command: Command): Array<string> {
  return command.args.filter(arg => !isFlag(arg));
}

function isFlag(arg: string): boolean {
  return arg.startsWith('-');
}

program.parseAsync(process.argv).catch((error: unknown) => {
  // By name, not instanceof: a hook may throw the SsuError of the package's CommonJS build.
  if (error instanceof Error && error.name === SsuError.name) logError(error.message);
  else logError(error instanceof Error ? (error.stack ?? error.message) : String(error));
  process.exit(1);
});
