import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

const cliPath = path.resolve(import.meta.dirname, '../dist/cli.js');
let workspace: string;
let repo: string;

const git = (cwd: string, ...args: Array<string>): string => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

function ssu(...args: Array<string>): { status: number; output: string } {
  try {
    const output = execFileSync('node', [cliPath, ...args], { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    return { status: 0, output };
  } catch (error: unknown) {
    const failure = error as { status: number; stdout: string; stderr: string };
    return { status: failure.status, output: `${failure.stdout}${failure.stderr}` };
  }
}

/** The config imports a repo module through a tsconfig path alias, as the website's config will. */
const CONFIG = `
import { recordHook } from 'scripts/recordHook';

export default {
  projectName: 'fixture',
  stages: { dev: {}, prod: { protected: true, branch: 'main' } },
  checks: ['node -e "require(\\'fs\\').appendFileSync(\\'.ssu-log\\', \\'check {stage}\\\\n\\')"'],
  deploy: 'node -e "require(\\'fs\\').appendFileSync(\\'.ssu-log\\', \\'deploy {stage}\\\\n\\')"',
  tag: false,
  hooks: { afterDeploy: recordHook },
};
`;

const HOOK_MODULE = `
import { appendFileSync } from 'node:fs';
export function recordHook(context: { stage: string; extraArgs: Array<string> }): void {
  appendFileSync('.ssu-log', 'afterDeploy ' + context.stage + ' ' + context.extraArgs.join(',') + '\\n');
}
`;

beforeAll(() => {
  execFileSync('yarn', ['-s', 'build'], { cwd: path.resolve(import.meta.dirname, '..'), stdio: 'ignore' });
});

beforeEach(() => {
  workspace = mkdtempSync(path.join(tmpdir(), 'ssu-test-'));
  const origin = path.join(workspace, 'origin.git');
  repo = path.join(workspace, 'repo');
  git(workspace, 'init', '--quiet', '--bare', '--initial-branch=main', origin);
  git(workspace, 'clone', '--quiet', origin, repo);
  git(repo, 'config', 'user.email', 'test@example.com');
  git(repo, 'config', 'user.name', 'Test');
  mkdirSync(path.join(repo, 'scripts'));
  writeFileSync(path.join(repo, 'scripts/recordHook.ts'), HOOK_MODULE);
  writeFileSync(path.join(repo, 'tsconfig.scripts.json'), JSON.stringify({ compilerOptions: { baseUrl: '.', paths: { 'scripts/*': ['./scripts/*'] } } }));
  writeFileSync(path.join(repo, 'ssu.config.ts'), CONFIG);
  writeFileSync(path.join(repo, '.gitignore'), '.ssu-log\n');
  writeFileSync(path.join(repo, 'package.json'), '{\n    "name": "fixture",\n    "version": "1.2.3"\n}\n');
  git(repo, 'add', '.');
  git(repo, 'commit', '--quiet', '-m', 'init');
  git(repo, 'push', '--quiet', '-u', 'origin', 'main');
  git(repo, 'checkout', '--quiet', '-b', 'dev');
  git(repo, 'push', '--quiet', '-u', 'origin', 'dev');
});

afterEach(() => rmSync(workspace, { recursive: true, force: true }));

const log = (): string => readFileSync(path.join(repo, '.ssu-log'), 'utf8');

describe('ssu release', () => {
  it('releases the stage of the checked-out branch and passes unknown flags to hooks', () => {
    const result = ssu('release', '--invalidate-cache', '--tsconfig', 'tsconfig.scripts.json');
    expect(result.status, result.output).toBe(0);
    expect(log()).toBe('check dev\ndeploy dev\nafterDeploy dev --invalidate-cache\n');
  });

  it('runs nothing but guards on --dry-run', () => {
    const result = ssu('release', 'dev', '--dry-run', '--tsconfig', 'tsconfig.scripts.json');
    expect(result.status, result.output).toBe(0);
    expect(result.output).toContain('would run: node -e');
    expect(() => log()).toThrow();
  });

  it('refuses to release with uncommitted changes unless forced', () => {
    writeFileSync(path.join(repo, 'dirty.txt'), 'x');
    expect(ssu('release', 'dev', '--tsconfig', 'tsconfig.scripts.json')).toMatchObject({ status: 1 });
    expect(ssu('release', 'dev', '--force', '--tsconfig', 'tsconfig.scripts.json')).toMatchObject({ status: 0 });
    expect(log()).toBe('deploy dev\nafterDeploy dev \n');
  });

  it('refuses a protected stage off the main branch even with --yes', () => {
    const result = ssu('release', 'prod', '--yes', '--tsconfig', 'tsconfig.scripts.json');
    expect(result.status).toBe(1);
    expect(result.output).toContain('only releases from main');
  });

  it.each([
    ['CommonJS', '{}'],
    ['ES module', '{ "type": "module" }'],
  ])('loads a config that imports defineConfig from a %s project', (_kind, packageJson) => {
    mkdirSync(path.join(repo, 'node_modules'));
    symlinkSync(path.resolve(import.meta.dirname, '..'), path.join(repo, 'node_modules/simple-serverless-uploader'));
    writeFileSync(path.join(repo, 'package.json'), packageJson);
    writeFileSync(
      path.join(repo, 'ssu.config.ts'),
      "import { defineConfig } from 'simple-serverless-uploader';\nexport default defineConfig({ projectName: 'x', stages: { dev: {} }, deploy: 'echo deployed' });\n"
    );
    const result = ssu('release', 'dev', '--force', '--dry-run');
    expect(result.status, result.output).toBe(0);
    expect(result.output).toContain('would run: echo deployed');
  });

  it('fails with a clear error when the config is invalid', () => {
    writeFileSync(path.join(repo, 'ssu.config.ts'), 'export default { projectName: "x", stages: {}, deploy: "d" };');
    const result = ssu('release', 'dev');
    expect(result.status).toBe(1);
    expect(result.output).toContain('declare at least one stage');
  });
});

describe('ssu merge', () => {
  it('merges the current branch into the stage branch, pushes it and returns', () => {
    git(repo, 'checkout', '--quiet', '-b', 'feature/x');
    writeFileSync(path.join(repo, 'feature.txt'), 'x');
    git(repo, 'add', '.');
    git(repo, 'commit', '--quiet', '-m', 'feature');

    const result = ssu('merge', 'dev', '--tsconfig', 'tsconfig.scripts.json');
    expect(result.status, result.output).toBe(0);
    expect(git(repo, 'rev-parse', '--abbrev-ref', 'HEAD')).toBe('feature/x');
    expect(git(repo, 'log', '--format=%s', '-1', 'origin/dev')).toBe('feature');
  });

  it('refuses to rebuild a stage branch that has unpushed commits', () => {
    writeFileSync(path.join(repo, 'local.txt'), 'x');
    git(repo, 'add', '.');
    git(repo, 'commit', '--quiet', '-m', 'unpushed on dev');
    git(repo, 'checkout', '--quiet', '-b', 'feature/y');

    const result = ssu('merge', 'dev', '--tsconfig', 'tsconfig.scripts.json');
    expect(result.status).toBe(1);
    expect(result.output).toContain('1 commit(s) not on origin/dev');
    expect(git(repo, 'log', '--format=%s', '-1', 'dev')).toBe('unpushed on dev');
    expect(git(repo, 'rev-parse', '--abbrev-ref', 'HEAD')).toBe('feature/y');
  });
});

describe('ssu sync', () => {
  it('merges the latest origin main into the current branch and pushes it', () => {
    git(repo, 'checkout', '--quiet', 'main');
    writeFileSync(path.join(repo, 'hotfix.txt'), 'x');
    git(repo, 'add', '.');
    git(repo, 'commit', '--quiet', '-m', 'hotfix on main');
    git(repo, 'push', '--quiet');
    git(repo, 'reset', '--quiet', '--hard', 'HEAD~1'); // the local main is stale: sync must use origin/main
    git(repo, 'checkout', '--quiet', 'dev');

    const result = ssu('sync', '--tsconfig', 'tsconfig.scripts.json');
    expect(result.status, result.output).toBe(0);
    expect(git(repo, 'log', '--format=%s', 'origin/dev')).toContain('hotfix on main');
    expect(git(repo, 'rev-parse', '--abbrev-ref', 'HEAD')).toBe('dev');
  });
});

describe('ssu version', () => {
  it('runs the checks, then commits and pushes the bumped version keeping the file format', () => {
    const result = ssu('version', 'minor', '--tsconfig', 'tsconfig.scripts.json');
    expect(result.status, result.output).toBe(0);
    expect(readFileSync(path.join(repo, 'package.json'), 'utf8')).toBe('{\n    "name": "fixture",\n    "version": "1.3.0"\n}\n');
    expect(git(repo, 'log', '--format=%s', '-1', 'origin/dev')).toBe('1.3.0');
  });

  it('bumps the first version in a non-JSON versionFile, skipping stage-only required checks', () => {
    mkdirSync(path.join(repo, 'src/config'), { recursive: true });
    writeFileSync(path.join(repo, 'src/config/appVersion.ts'), "export const APP_VERSION = '3.6.59';\n");
    // The required check would fail, but it needs a stage, so `ssu version` must skip it.
    writeFileSync(
      path.join(repo, 'ssu.config.ts'),
      CONFIG.replace('tag: false,', "tag: false,\n  versionFile: 'src/config/appVersion.ts',\n  requiredChecks: ['node -e \"process.exit(1)\" {stage}'],")
    );
    git(repo, 'add', '.');
    git(repo, 'commit', '--quiet', '-m', 'version file');
    git(repo, 'push', '--quiet');

    const result = ssu('version', 'patch', '--tsconfig', 'tsconfig.scripts.json');
    expect(result.status, result.output).toBe(0);
    expect(readFileSync(path.join(repo, 'src/config/appVersion.ts'), 'utf8')).toBe("export const APP_VERSION = '3.6.60';\n");
    expect(git(repo, 'log', '--format=%s', '-1', 'origin/dev')).toBe('3.6.60');
  });
});
