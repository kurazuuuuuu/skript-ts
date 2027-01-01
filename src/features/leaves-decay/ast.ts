export type LeavesDecayEvent = "leavesDecay";

/** What this feature adds to the AST (registered in ../nodes.ts). */
export interface Nodes {
  event: LeavesDecayEvent;
  expr: never;
  cond: never;
  stmt: never;
  top: never;
}
