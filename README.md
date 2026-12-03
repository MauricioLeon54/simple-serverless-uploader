# simple-serverless-uploader (`ssu`)

One release workflow for every project. Each repo adds the dependency, declares what differs in an `ssu.config.ts`, and gets the same `release`, `merge` and `version` commands with the same git guards.

```bash
pnpm add -D simple-serverless-uploader
npx ssu init        # writes ssu.config.ts
```

```jsonc
// package.json
"scripts": {
  "release:dev": "ssu release dev",
  "release:prod": "ssu release prod",
  "release:branch": "ssu release --from-branch",
  "merge-to:dev": "ssu merge dev",
  "merge-to:dev:release": "ssu merge dev --release",
  "tie-with-main": "ssu sync",
  "version:patch": "ssu version patch"
}
```

Requires Node 20.18+ and git.

## Config

```ts
// ssu.config.ts
import { defineConfig } from 'simple-serverless-uploader';

export default defineConfig({
  projectName: 'my-server',
  mainBranch: 'main', // default
  stages: {
    dev: {}, // its branch defaults to the stage name
    test: { protected: true },
    prod: { protected: true, branch: 'main' },
  },
  branchPreview: { deploy: 'npx sls deploy --stage {stage}' }, // enables `ssu release --from-branch`
  env: { AWS_PROFILE: 'my-profile' }, // added to every command
  install: 'pnpm install',
  checks: ['pnpm lint', 'pnpm typescript'], // --force may skip these
  requiredChecks: ['pnpm env:check {stage}'], // never skipped
  build: 'pnpm build:{stage}', // optional; stages can override build and deploy
  deploy: 'npx sls deploy --stage {stage}',
  tag: { timeZone: 'America/Monterrey' }, // or false
  versionFile: 'src/config/appVersion.ts', // default package.json; elsewhere the first MAJOR.MINOR.PATCH is bumped
  hooks: {
    validate: context => {}, // read-only, also runs on --dry-run
    beforeDeploy: context => {},
    afterDeploy: async context => {}, // e.g. post to Slack
    onFailure: async (context, error) => {},
  },
});
```

`{stage}` in any command is replaced by the stage name. A stage (or `branchPreview`) can override `build`, `deploy` and `requiredChecks`. The config is validated on load; a missing or invalid config is an error, never a silent default.

Hooks can import your repo's own modules. If they use tsconfig path aliases, point ssu at that tsconfig: `ssu --tsconfig tsconfig.scripts.json release dev`.

A hook receives `{ projectName, stage, isBranchPreview, isForced, isDryRun, extraArgs, cwd, run, read }`. `run`/`read` execute shell commands with the config `env`. `extraArgs` holds flags ssu does not know (`ssu release dev --invalidate-cache`). Pass-through flags must be boolean or `--key=value`.

## Commands

| Command | What it does |
|---|---|
| `ssu release [stage]` | validate hook → confirm (protected) → must be on `mainBranch` (protected) → clean tree → in sync with upstream → install → checks → required checks → build → `beforeDeploy` → deploy → tag → `afterDeploy`. Without a stage, it uses the stage whose branch is checked out. |
| `ssu release --from-branch` | Same flow for a preview stage named after the current branch (`feature/My-Thing` → `my-thing`), using `branchPreview`. |
| `ssu merge <stage> [--release]` | Merges the current branch into the stage's branch, pushes it, optionally releases it, and checks the original branch out again. Refuses when the local stage branch has unpushed commits. |
| `ssu sync` | Merges the latest `origin/<mainBranch>` into the current branch and pushes it. |
| `ssu version <major\|minor\|patch>` | Guards, install and checks, then commits and pushes the new version in `versionFile`. |
| `ssu init` | Writes a starter `ssu.config.ts`. |

Global options (place them before or after the command):

- `--dry-run` runs the validate hook and the git guards, lists every other step, and reports every failure at once.
- `-f, --force` skips the git guards and `checks` in an emergency. It never skips `requiredChecks`, the build or the deploy.
- `-y, --yes` confirms protected stages without typing the stage name (for CI).
- `--tsconfig <path>` sets the tsconfig used to load `ssu.config.ts`.

## Programmatic API

`defineConfig`, the config and hook types, `Shell`, `SsuError`, `normalizeBranchName`, `formatReleaseTag` and the `log*` helpers are exported for repo-specific scripts.

## Upgrading from 0.0.x

`ssu deploy <type> --stage <stage>` and `ssu.config.js` with `serverlessFile`/`gitImplementationEnabled` are gone. Use `ssu release <stage>` and put the deploy command in `deploy`.
