import { defineConfig } from 'tsup';

export default defineConfig([
  // The library is also built as CommonJS: a config in a CommonJS project loads it with require().
  { entry: ['src/index.ts'], format: ['esm', 'cjs'], target: 'node20', dts: true, clean: true, sourcemap: true },
  { entry: ['src/cli.ts'], format: ['esm'], target: 'node20', sourcemap: true },
]);
