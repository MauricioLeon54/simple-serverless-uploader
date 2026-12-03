/** Turns `feature/My_Thing` into a stage-safe name such as `my_thing`. */
export function normalizeBranchName(branch: string): string {
  return branch
    .replace(/^(feature|bugfix|hotfix|project|chore|fix|refactor|release)\//i, '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '-')
    .replace(/^[-_]+|-+$/g, '');
}
