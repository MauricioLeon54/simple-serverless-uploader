import { existsSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { CONFIG_FILE_NAMES } from 'src/config/loadConfig';
import { SsuError } from 'src/errors/SsuError';
import { logSuccess } from 'src/log/log';

const TEMPLATE = `import { defineConfig } from 'simple-serverless-uploader';

export default defineConfig({
  projectName: '{projectName}',
  mainBranch: 'main',
  stages: {
    dev: {},
    prod: { protected: true, branch: 'main' },
  },
  env: {},
  install: 'pnpm install',
  checks: ['pnpm lint', 'pnpm typescript'],
  requiredChecks: [],
  deploy: 'npx serverless deploy --stage {stage}',
  tag: { timeZone: 'UTC' },
});
`;

export function initConfig(cwd: string): void {
  const existing = CONFIG_FILE_NAMES.find(name => existsSync(path.join(cwd, name)));
  if (existing) throw new SsuError(`${existing} already exists`);
  const filePath = path.join(cwd, 'ssu.config.ts');
  writeFileSync(filePath, TEMPLATE.replace('{projectName}', path.basename(cwd)));
  logSuccess(`Created ${filePath}`);
}
