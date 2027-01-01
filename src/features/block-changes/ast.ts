import type { Expr, SourceLoc } from "../../ast.js";

/** Blocks and hanging entities that change without a player breaking or placing them by hand. */
export type BlockChangesEvent =
  | "bucketFill"
  | "bucketEmpty"
  | "pistonExtend"
  | "pistonRetract"
  | "explode"
  | "blockFlow"
  | "blockIgnite"
  | "blockBurn"
  | "pressurePlate"
  | "tripwire"
  | "entityChangeBlock"
  | "brew"
  | "hangingBreak";

export type BlockChangesExpr =
  // Lists: loopList() visits them.
  | { kind: "movedBlocks" }
  | { kind: "explodedBlocks" }
  | { kind: "brewingResults" }
  // `future event-block`: where the liquid of a flow event is going.
  | { kind: "futureBlock" }
  | { kind: "hangingEntity" }
  | { kind: "hangingRemover" };

export type BlockChangesStmt =
  // `remove <block> from exploded blocks`: the explosion leaves the block alone.
  { kind: "spareBlock"; block: Expr; loc?: SourceLoc };

/** What this feature adds to the AST (registered in ../nodes.ts). */
export interface Nodes {
  event: BlockChangesEvent;
  expr: BlockChangesExpr;
  cond: never;
  stmt: BlockChangesStmt;
  top: never;
}
