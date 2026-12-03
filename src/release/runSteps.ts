import { styleText } from 'node:util';

import { SsuError } from 'src/errors/SsuError';
import type { Step } from 'src/release/Step';

/**
 * Runs steps in order and stops at the first failure. A dry run instead runs only the read-only steps, keeps
 * going past failures so one run reports every problem, and fails at the end if any step failed.
 */
export async function runSteps(steps: Array<Step>, options: { isForced: boolean; isDryRun: boolean }): Promise<void> {
  const dryRunFailures: Array<string> = [];
  for (const step of steps) {
    if (options.isForced && step.isSkippedWhenForced) {
      console.log(styleText('yellow', `⏭  skipped (--force): ${step.label}`));
      continue;
    }
    if (!options.isDryRun) {
      await step.run();
      continue;
    }
    if (!step.isReadOnly) {
      console.log(styleText('gray', `•  would run: ${step.label}`));
      continue;
    }
    try {
      await step.run();
      console.log(styleText('green', `✓  ${step.label}`));
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      dryRunFailures.push(`${step.label}: ${message}`);
      console.log(styleText('red', `✗  ${step.label}: ${message}`));
    }
  }
  if (dryRunFailures.length > 0) throw new SsuError(`The real run would stop at ${dryRunFailures.length} failed step(s):\n  ${dryRunFailures.join('\n  ')}`);
}
