import type { SsuConfig, StageConfig } from 'src/config/SsuConfig';
import { SsuError } from 'src/errors/SsuError';
import { normalizeBranchName } from 'src/git/normalizeBranchName';

export type ReleaseTarget = {
  stage: string;
  stageConfig: StageConfig;
  isBranchPreview: boolean;
};

/** Picks the stage from the argument, from `--from-branch`, or from the stage whose branch is checked out. */
export function resolveReleaseTarget(config: SsuConfig, request: { stage?: string; isFromBranch: boolean; currentBranch: string }): ReleaseTarget {
  if (request.isFromBranch) {
    if (request.stage) throw new SsuError('Pass either a stage or --from-branch, not both');
    if (!config.branchPreview) throw new SsuError('Branch releases are disabled; add "branchPreview" to the config to enable them');
    const stage = normalizeBranchName(request.currentBranch);
    if (!stage) throw new SsuError(`Branch "${request.currentBranch}" does not produce a usable stage name`);
    if (Object.hasOwn(config.stages, stage)) throw new SsuError(`Branch "${request.currentBranch}" maps to the configured stage "${stage}"; release it with "ssu release ${stage}"`);
    return { stage, stageConfig: { ...config.branchPreview, protected: false }, isBranchPreview: true };
  }

  const stageNames = Object.keys(config.stages);
  const stage = request.stage?.toLowerCase() ?? stageNames.find(name => (config.stages[name].branch ?? name) === request.currentBranch);
  if (!stage) throw new SsuError(`Branch "${request.currentBranch}" belongs to no stage; pass one of: ${stageNames.join(', ')}`);

  if (!Object.hasOwn(config.stages, stage)) throw new SsuError(`Unknown stage "${stage}"; expected one of: ${stageNames.join(', ')}`);
  return { stage, stageConfig: config.stages[stage], isBranchPreview: false };
}
