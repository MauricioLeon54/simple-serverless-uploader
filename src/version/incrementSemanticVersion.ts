import { SsuError } from 'src/errors/SsuError';

export const VersionIncrements = { MAJOR: 'major', MINOR: 'minor', PATCH: 'patch' } as const;
export type VersionIncrement = (typeof VersionIncrements)[keyof typeof VersionIncrements];

export function incrementSemanticVersion(version: string, increment: VersionIncrement): string {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (!match) throw new SsuError(`package.json version "${version}" is not MAJOR.MINOR.PATCH`);
  const [major, minor, patch] = match.slice(1).map(Number);
  switch (increment) {
    case VersionIncrements.MAJOR:
      return `${major + 1}.0.0`;
    case VersionIncrements.MINOR:
      return `${major}.${minor + 1}.0`;
    case VersionIncrements.PATCH:
      return `${major}.${minor}.${patch + 1}`;
    default:
      return assertNever(increment);
  }
}

function assertNever(value: never): never {
  throw new SsuError(`Unknown version increment: ${String(value)}`);
}
