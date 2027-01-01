import type { BlockExpr, EventPriority, Stmt, TopLevel } from "../../ast.js";
import type { EventBody } from "../../builder.js";
import {
  bodyOf,
  eventWithFilter,
  requireFilterKeys,
  requirePriority,
  withLoc,
} from "../../builder.js";
import { eventBlock } from "../event-values/api.js";

/** The context of an onLeavesDecay handler: the block about to decay. There is no player in this event (Skript rejects `player()` in it, probed). */
export interface LeavesDecayCtx {
  eventBlock(): BlockExpr;
}

const leavesDecayCtx: LeavesDecayCtx = {
  eventBlock: () => eventBlock(),
};

/** Filter options for onLeavesDecay: the handler priority. */
export interface LeavesDecayFilter {
  priority?: EventPriority;
}

/**
 * Construct an on-leaves-decay event: leaves that are about to decay
 * (too far from a log, and not placed by a player). `eventBlock()` is
 * the decaying block; cancelling the event keeps it. Emits Skript's
 * `on leaves decay` (probed on 2.17.1).
 */
export function onLeavesDecay(body: readonly Stmt[], filter?: LeavesDecayFilter): TopLevel;
export function onLeavesDecay(
  body: (ctx: LeavesDecayCtx) => readonly Stmt[],
  filter?: LeavesDecayFilter,
): TopLevel;
export function onLeavesDecay(
  body: EventBody<LeavesDecayCtx>,
  filter?: LeavesDecayFilter,
): TopLevel {
  requireFilterKeys(filter, ["priority"], "onLeavesDecay");
  return withLoc(
    eventWithFilter(
      "leavesDecay",
      bodyOf(body, leavesDecayCtx),
      {},
      requirePriority(filter?.priority, "onLeavesDecay"),
    ),
  );
}
