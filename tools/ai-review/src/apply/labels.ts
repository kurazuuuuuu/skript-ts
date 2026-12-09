import type { Decision } from "../decide.ts";
import type { GitHub } from "../github/index.ts";
import { LABELS, type LabelName } from "../types.ts";

export const STATE_LABELS: LabelName[] = [
  LABELS.pending,
  LABELS.approved,
  LABELS.blocked,
  LABELS.unverified,
];

export function labelChanges(
  decision: Pick<Decision, "outcome" | "label">,
  current: string[],
): { add: LabelName[]; remove: LabelName[] } {
  const target: LabelName[] = [decision.label];
  if (decision.outcome === "human") target.push(LABELS.human);
  const managed: LabelName[] = [...STATE_LABELS, LABELS.human];
  return {
    add: target.filter((l) => !current.includes(l)),
    remove: managed.filter((l) => current.includes(l) && !target.includes(l)),
  };
}

export async function setStateLabels(
  gh: GitHub,
  number: number,
  decision: Pick<Decision, "outcome" | "label">,
  current?: string[],
): Promise<void> {
  const labels = current ?? (await gh.getPullState(number)).labels;
  const { add, remove } = labelChanges(decision, labels);
  await gh.addLabels(number, add);
  for (const label of remove) await gh.removeLabel(number, label);
}

export async function markPending(gh: GitHub, number: number, current: string[]): Promise<void> {
  const label = LABELS.pending;
  await gh.ensureLabel(label);
  for (const name of STATE_LABELS) {
    if (name !== label && current.includes(name)) await gh.removeLabel(number, name);
  }
  await gh.addLabels(number, [label]);
}
