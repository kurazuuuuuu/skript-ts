import type {
  EntityExpr,
  EntityExprInput,
  Expr,
  LocationExprInput,
  NumArg,
  Stmt,
  TextExprInput,
} from "../../ast.js";
import { withLoc } from "../../builder.js";
import { numberArg, tagArg } from "../displays/args.js";
import type { InteractionProp } from "./ast.js";

// ---------------------------------------------------------------------------
// Interaction entities: invisible boxes that take a player's clicks. Skript
// 2.17.1 has syntax for all of it, so scripts run in both modes. The clicks
// arrive in the existing events, onRightClick and onDamage; see
// docs/reference/interactions.md.
// ---------------------------------------------------------------------------

/** What an interaction entity has. */
export interface InteractionOptions {
  /** The sides of the box in blocks (default 1). The location is the middle of its bottom. */
  width?: NumArg;
  height?: NumArg;
  /** Whether the player's arm swings on a click (default false). Clicks arrive either way. */
  responsive?: boolean;
  /** A scoreboard tag to add, to tell the box apart in a click and to find it with interactionTagged(). */
  tag?: string | TextExprInput;
  /** Whether it is saved with its chunk (default true). False: it is gone when the chunk unloads or the server stops. */
  persistent?: boolean;
}

/** The interactions interactionsTagged() finds. */
export type InteractionListExpr = Extract<Expr, { kind: "interactionsTagged" }>;

/** One interaction, or several: the result of interactionsTagged() or a list variable. */
export type InteractionTarget = EntityExprInput | InteractionListExpr;

function propsOf(o: InteractionOptions): InteractionProp[] {
  const props: InteractionProp[] = [];
  for (const prop of ["width", "height"] as const) {
    const value = o[prop];
    if (value !== undefined) {
      props.push({ prop, value: numberArg(`interaction ${prop}`, value, 0, Infinity) });
    }
  }
  if (o.responsive !== undefined) props.push({ prop: "responsive", value: o.responsive });
  if (o.tag !== undefined) props.push({ prop: "tag", value: tagArg("interaction", o.tag) });
  if (o.persistent !== undefined) props.push({ prop: "persistent", value: o.persistent });
  return props;
}

/**
 * Construct a spawn statement for an interaction entity: an invisible box
 * that players can click. A right click arrives in onRightClick as
 * clickedEntity(), a left click in onDamage as victim(), with the player as
 * attacker(). The new box is lastSpawnedEntity() afterwards.
 */
export function spawnInteraction(
  at: LocationExprInput | EntityExprInput,
  options: InteractionOptions = {},
): Stmt {
  return withLoc({ kind: "spawnInteraction", at, props: propsOf(options) });
}

/** Construct a statement that changes the given properties of an interaction, or of several, and keeps the others. */
export function setInteraction(target: InteractionTarget, changes: InteractionOptions): Stmt {
  const props = propsOf(changes);
  if (props.length === 0) {
    throw new RangeError("setInteraction needs at least one property to change");
  }
  return withLoc({ kind: "setInteraction", target, props });
}

/** Construct a statement that removes an interaction, or several. Anything else is left alone. */
export function removeInteraction(target: InteractionTarget): Stmt {
  return withLoc({ kind: "removeInteraction", target });
}

/** Construct an expression for the interaction that carries a scoreboard tag, or no value. Only loaded chunks are searched; with several, any one. */
export function interactionTagged(tag: string | TextExprInput): EntityExpr {
  return { kind: "interactionTagged", tag: tagArg("interaction", tag) } as EntityExpr;
}

/** Construct an expression for all interactions that carry a scoreboard tag, in the loaded chunks. */
export function interactionsTagged(tag: string | TextExprInput): InteractionListExpr {
  return { kind: "interactionsTagged", tag: tagArg("interaction", tag) };
}
