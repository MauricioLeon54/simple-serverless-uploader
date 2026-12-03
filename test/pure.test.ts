import { parseConfig } from 'src/config/parseConfig';
import type { HookContext, SsuConfigInput } from 'src/config/SsuConfig';
import { SsuError } from 'src/errors/SsuError';
import { normalizeBranchName } from 'src/git/normalizeBranchName';
import { buildReleaseSteps } from 'src/release/buildReleaseSteps';
import { formatReleaseTag } from 'src/release/formatReleaseTag';
import { resolveReleaseTarget } from 'src/release/resolveReleaseTarget';
import { runSteps } from 'src/release/runSteps';
import type { Step } from 'src/release/Step';
import { Shell } from 'src/shell/Shell';
import { incrementSemanticVersion } from 'src/version/incrementSemanticVersion';
import { describe, expect, it, vi } from 'vitest';

const baseConfig = {
  projectName: 'demo',
  stages: { dev: {}, prod: { protected: true, branch: 'main' } },
  install: 'pnpm install',
  checks: ['pnpm lint'],
  requiredChecks: ['pnpm env:check {stage}'],
  build: 'pnpm build:{stage}',
  deploy: 'npx sls deploy --stage {stage}',
  branchPreview: { deploy: 'npx sls deploy --stage {stage} --preview' },
} satisfies SsuConfigInput;

describe('incrementSemanticVersion', () => {
  it('increments each part and resets the lower ones', () => {
    expect(incrementSemanticVersion('3.6.59', 'patch')).toBe('3.6.60');
    expect(incrementSemanticVersion('3.6.59', 'minor')).toBe('3.7.0');
    expect(incrementSemanticVersion('3.6.59', 'major')).toBe('4.0.0');
  });

  it('rejects versions that are not MAJOR.MINOR.PATCH', () => {
    expect(() => incrementSemanticVersion('1.0.0-beta.1', 'patch')).toThrow(SsuError);
  });
});

describe('normalizeBranchName', () => {
  it('drops the branch-type prefix and makes the name stage-safe', () => {
    expect(normalizeBranchName('feature/Ticket_Templates')).toBe('ticket_templates');
    expect(normalizeBranchName('project/pos.restaurant v2')).toBe('pos-restaurant-v2');
    expect(normalizeBranchName('hotfix/--x--')).toBe('x');
  });
});

describe('formatReleaseTag', () => {
  it('formats the instant in the requested time zone', () => {
    const instant = new Date('2026-12-03T05:07:00Z');
    expect(formatReleaseTag('prod', instant, 'UTC')).toBe('prod-2026-12-03_05.07');
    expect(formatReleaseTag('prod', instant, 'America/Monterrey')).toBe('prod-2026-12-02_23.07');
  });
});

describe('parseConfig', () => {
  it('applies defaults', () => {
    const config = parseConfig({ projectName: 'demo', stages: { dev: {} }, deploy: 'deploy' }, 'test');
    expect(config).toMatchObject({ mainBranch: 'main', checks: [], requiredChecks: [], env: {}, tag: { timeZone: 'UTC' }, hooks: {} });
    expect(config.stages.dev.protected).toBe(false);
  });

  it.each([
    ['a stage name that is not shell-safe', { ...baseConfig, stages: { 'Prod; rm -rf': {} } }],
    ['a missing deploy command', { ...baseConfig, deploy: undefined }],
    ['an unknown key', { ...baseConfig, deplyo: 'x' }],
    ['no stages', { ...baseConfig, stages: {} }],
    ['an invalid time zone', { ...baseConfig, tag: { timeZone: 'Mars/Olympus' } }],
    ['a hook that is not a function', { ...baseConfig, hooks: { afterDeploy: 'notify' } }],
  ])('rejects %s', (_case, value: unknown) => {
    expect(() => parseConfig(value, 'test')).toThrow(SsuError);
  });
});

describe('resolveReleaseTarget', () => {
  const config = parseConfig(baseConfig, 'test');

  it('uses the stage whose branch is checked out when no stage is passed', () => {
    expect(resolveReleaseTarget(config, { isFromBranch: false, currentBranch: 'main' }).stage).toBe('prod');
    expect(resolveReleaseTarget(config, { isFromBranch: false, currentBranch: 'dev' }).stage).toBe('dev');
  });

  it('accepts an explicit stage in any case', () => {
    expect(resolveReleaseTarget(config, { stage: 'PROD', isFromBranch: false, currentBranch: 'feature/x' }).stageConfig.protected).toBe(true);
  });

  it('rejects unknown stages, including inherited object keys', () => {
    expect(() => resolveReleaseTarget(config, { stage: 'qa', isFromBranch: false, currentBranch: 'main' })).toThrow(/Unknown stage/);
    expect(() => resolveReleaseTarget(config, { stage: 'constructor', isFromBranch: false, currentBranch: 'main' })).toThrow(/Unknown stage/);
    expect(() => resolveReleaseTarget(config, { isFromBranch: false, currentBranch: 'feature/x' })).toThrow(/belongs to no stage/);
  });

  it('turns the branch into an unprotected preview stage', () => {
    expect(resolveReleaseTarget(config, { isFromBranch: true, currentBranch: 'feature/Store-Notes' })).toEqual({
      stage: 'store-notes',
      stageConfig: { deploy: 'npx sls deploy --stage {stage} --preview', protected: false },
      isBranchPreview: true,
    });
  });

  it('refuses a branch preview that would overwrite a configured stage or is disabled', () => {
    expect(() => resolveReleaseTarget(config, { isFromBranch: true, currentBranch: 'feature/dev' })).toThrow(/configured stage/);
    const withoutPreview = parseConfig({ ...baseConfig, branchPreview: undefined }, 'test');
    expect(() => resolveReleaseTarget(withoutPreview, { isFromBranch: true, currentBranch: 'feature/x' })).toThrow(/disabled/);
  });
});

describe('buildReleaseSteps', () => {
  const config = parseConfig({ ...baseConfig, hooks: { validate: () => undefined, afterDeploy: () => undefined } }, 'test');
  const shell = new Shell(process.cwd());
  const context: HookContext = { projectName: 'demo', stage: 'dev', isBranchPreview: false, isForced: false, isDryRun: false, extraArgs: [], cwd: process.cwd(), run: () => undefined, read: () => '' };
  const options = { cwd: process.cwd(), isForced: false, isDryRun: false, isConfirmed: false, extraArgs: [] };
  const labelsFor = (stage: string, isConfirmed = false): Array<string> =>
    buildReleaseSteps(config, resolveReleaseTarget(config, { stage, isFromBranch: false, currentBranch: 'main' }), shell, context, { ...options, isConfirmed }).map(({ label }) => label);

  it('orders a protected release with confirmation and the main-branch guard', () => {
    expect(labelsFor('prod')).toEqual([
      'hook: validate',
      'confirm release to "prod"',
      'guard: releasing from main',
      'guard: working tree is clean',
      'guard: branch is in sync with its upstream',
      'pnpm install',
      'guard: install changed no files',
      'pnpm lint',
      'pnpm env:check prod',
      'pnpm build:prod',
      'npx sls deploy --stage prod',
      'tag prod-<date> and push it',
      'hook: afterDeploy',
    ]);
  });

  it('skips confirmation with --yes and the main-branch guard on unprotected stages', () => {
    expect(labelsFor('prod', true)).not.toContain('confirm release to "prod"');
    expect(labelsFor('dev')).not.toContain('guard: releasing from main');
  });

  it('lets a stage replace the required checks', () => {
    const previewConfig = parseConfig({ ...baseConfig, branchPreview: { requiredChecks: [] } }, 'test');
    const target = resolveReleaseTarget(previewConfig, { isFromBranch: true, currentBranch: 'feature/x' });
    expect(buildReleaseSteps(previewConfig, target, shell, context, options).map(({ label }) => label)).not.toContain('pnpm env:check x');
  });

  it('never lets --force skip required checks, the build or the deploy', () => {
    const steps = buildReleaseSteps(config, resolveReleaseTarget(config, { stage: 'dev', isFromBranch: false, currentBranch: 'dev' }), shell, context, options);
    const skippable = steps.filter(step => step.isSkippedWhenForced).map(({ label }) => label);
    expect(skippable).toEqual(['guard: working tree is clean', 'guard: branch is in sync with its upstream', 'guard: install changed no files', 'pnpm lint']);
  });
});

describe('runSteps', () => {
  const stepsWithSpies = (): Array<Step & { run: ReturnType<typeof vi.fn> }> => [
    { label: 'guard', isReadOnly: true, isSkippedWhenForced: true, run: vi.fn() },
    { label: 'deploy', run: vi.fn() },
  ];

  it('runs only read-only steps on a dry run', async () => {
    const [guard, deploy] = stepsWithSpies();
    await runSteps([guard, deploy], { isForced: false, isDryRun: true });
    expect(guard.run).toHaveBeenCalledOnce();
    expect(deploy.run).not.toHaveBeenCalled();
  });

  it('skips force-skippable steps with --force', async () => {
    const [guard, deploy] = stepsWithSpies();
    await runSteps([guard, deploy], { isForced: true, isDryRun: false });
    expect(guard.run).not.toHaveBeenCalled();
    expect(deploy.run).toHaveBeenCalledOnce();
  });

  it('reports every failing read-only step on a dry run, then fails', async () => {
    const [guard, deploy] = stepsWithSpies();
    const secondGuard = { ...guard, label: 'second guard', run: vi.fn() };
    guard.run.mockImplementation(() => {
      throw new SsuError('dirty');
    });
    await expect(runSteps([guard, secondGuard, deploy], { isForced: false, isDryRun: true })).rejects.toThrow('1 failed step');
    expect(secondGuard.run).toHaveBeenCalledOnce();
    expect(deploy.run).not.toHaveBeenCalled();
  });

  it('stops at the first failing step', async () => {
    const [guard, deploy] = stepsWithSpies();
    guard.run.mockImplementation(() => {
      throw new SsuError('dirty');
    });
    await expect(runSteps([guard, deploy], { isForced: false, isDryRun: false })).rejects.toThrow('dirty');
    expect(deploy.run).not.toHaveBeenCalled();
  });
});
