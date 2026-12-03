import { z } from 'zod';

/** Stage names end up in shell commands, git tags and branch names, so they stay in a shell-safe alphabet. */
const StageNameSchema = z.string().regex(/^[a-z0-9][a-z0-9_-]*$/, 'stage names must be lowercase letters, digits, "-" or "_"');

const CommandSchema = z.string().trim().min(1);

const HookSchema = z.custom<ReleaseHook>(value => typeof value === 'function', 'must be a function');
const FailureHookSchema = z.custom<FailureHook>(value => typeof value === 'function', 'must be a function');

const TimeZoneSchema = z.string().refine(isValidTimeZone, 'must be an IANA time zone such as "America/Monterrey"');

const StageConfigSchema = z
  .object({
    /** Git branch that belongs to this stage: `ssu release` on it picks this stage, `ssu merge <stage>` merges into it. Defaults to the stage name. */
    branch: z.string().min(1).optional(),
    /** Protected stages ask for typed confirmation and only release from `mainBranch`. */
    protected: z.boolean().default(false),
    /** Overrides the top-level `build` command for this stage. */
    build: CommandSchema.optional(),
    /** Overrides the top-level `deploy` command for this stage. */
    deploy: CommandSchema.optional(),
    /** Replaces the top-level `requiredChecks` for this stage (e.g. a preview stage with no env file to check). */
    requiredChecks: z.array(CommandSchema).optional(),
  })
  .strict();

export const SsuConfigSchema = z
  .object({
    projectName: z.string().trim().min(1),
    mainBranch: z.string().min(1).default('main'),
    stages: z.record(StageNameSchema, StageConfigSchema).refine(stages => Object.keys(stages).length > 0, 'declare at least one stage'),
    /** Settings for `ssu release --from-branch`, which deploys the current branch to a stage named after it. Omit to disable branch releases. */
    branchPreview: StageConfigSchema.omit({ protected: true, branch: true }).optional(),
    /** Extra environment variables for every command ssu runs, e.g. `{ AWS_PROFILE: 'my-profile' }`. */
    env: z.record(z.string(), z.string()).default({}),
    /** Dependency install, run before the checks. Omit to skip. */
    install: CommandSchema.optional(),
    /** Quality checks that `--force` may skip in an emergency. */
    checks: z.array(CommandSchema).default([]),
    /** Checks that always run, even with `--force`. */
    requiredChecks: z.array(CommandSchema).default([]),
    build: CommandSchema.optional(),
    deploy: CommandSchema,
    /** File holding the version `ssu version` bumps: package.json's "version", or the first MAJOR.MINOR.PATCH in any other file. */
    versionFile: z.string().min(1).default('package.json'),
    /** Pushes a `<stage>-YYYY-MM-DD_HH.mm` tag after a deploy. `false` disables tagging. */
    tag: z.union([z.literal(false), z.object({ timeZone: TimeZoneSchema.default('UTC') }).strict()]).default({ timeZone: 'UTC' }),
    hooks: z
      .object({
        /** Read-only checks; also runs on `--dry-run`. */
        validate: HookSchema.optional(),
        beforeDeploy: HookSchema.optional(),
        afterDeploy: HookSchema.optional(),
        onFailure: FailureHookSchema.optional(),
      })
      .strict()
      .default({}),
  })
  .strict();

/** What a config file declares (defaults still unapplied). */
export type SsuConfigInput = z.input<typeof SsuConfigSchema>;
/** A parsed config with every default applied. */
export type SsuConfig = z.output<typeof SsuConfigSchema>;
export type StageConfig = z.output<typeof StageConfigSchema>;

export type HookContext = {
  projectName: string;
  /** Lowercase stage name; for a branch release it is the normalized branch name. */
  stage: string;
  isBranchPreview: boolean;
  isForced: boolean;
  isDryRun: boolean;
  /** Arguments ssu did not recognize, passed through for repo-specific flags such as `--invalidate-cache`. */
  extraArgs: Array<string>;
  cwd: string;
  /** Runs a shell command with the config `env`, streaming its output; throws on a non-zero exit. */
  run: (command: string) => void;
  /** Runs a shell command with the config `env` and returns its trimmed stdout. */
  read: (command: string) => string;
};

export type ReleaseHook = (context: HookContext) => void | Promise<void>;
export type FailureHook = (context: HookContext, error: unknown) => void | Promise<void>;

function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}
