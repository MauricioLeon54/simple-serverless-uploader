import { createInterface } from 'node:readline/promises';
import { styleText } from 'node:util';

import { SsuError } from 'src/errors/SsuError';

/** Typing the stage name, not just "y", keeps a muscle-memory Enter from releasing to production. */
export async function confirmStage(projectName: string, stage: string): Promise<void> {
  if (!process.stdin.isTTY) throw new SsuError(`"${stage}" is protected and there is no terminal to confirm in; pass --yes to confirm non-interactively`);
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = await prompt.question(styleText('red', `\nYou are releasing ${projectName} to the protected stage "${stage}".\nType ${stage} to continue: `));
    if (answer.trim() !== stage) throw new SsuError(`Confirmation did not match; nothing was released to ${stage}`);
  } finally {
    prompt.close();
  }
}
