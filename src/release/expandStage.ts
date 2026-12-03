/** Replaces every `{stage}` placeholder in a config command. */
export function expandStage(command: string, stage: string): string {
  return command.replaceAll('{stage}', stage);
}
