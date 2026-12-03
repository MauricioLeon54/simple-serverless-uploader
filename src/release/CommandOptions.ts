export type CommandOptions = {
  cwd: string;
  isForced: boolean;
  isDryRun: boolean;
  /** Skips the typed confirmation of protected stages. */
  isConfirmed: boolean;
  extraArgs: Array<string>;
};
