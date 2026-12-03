export type Step = {
  label: string;
  run: () => void | Promise<void>;
  /** Read-only steps (validation, git guards) also run on `--dry-run`. */
  isReadOnly?: boolean;
  /** Guards and checks that `--force` may bypass in an emergency. */
  isSkippedWhenForced?: boolean;
};
