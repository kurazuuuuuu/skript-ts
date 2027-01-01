import type {
  Cond,
  EventFilter,
  EventPriority,
  Expr,
  NumArg,
  SourceLoc,
  Stmt,
  TopLevel,
} from "./ast.js";
import { condKinds } from "./emit.js";
import { captureLoc } from "./loc.js";

/** Attach the TypeScript call-site location to a freshly built AST node. */
export function withLoc<T extends Stmt | TopLevel>(node: T): T {
  const loc: SourceLoc | undefined = captureLoc();
  if (loc !== undefined) node.loc = loc;
  return node;
}

/**
 * A value in a value position: either a built expression or a
 * plain JavaScript literal. Builders that take a `Value`
 * normalize literals automatically — a string becomes str(),
 * a number num(), a boolean bool() — so `plus(x, 1)` and
 * `equals(state, true)` emit exactly the same AST (and .sk)
 * as their explicitly wrapped forms.
 */
export type Value = Expr | string | number | boolean;

/** Normalize a Value to an Expr: literals become their literal expression nodes. */
export function toExpr(v: Value): Expr {
  if (typeof v === "string") return { kind: "string", value: v };
  if (typeof v === "number") return { kind: "number", value: v };
  if (typeof v === "boolean") return { kind: "boolean", value: v };
  return v;
}

/**
 * Normalize a NumArg to an Expr: a plain number becomes the same
 * `{ kind: "number", value }` node num() builds, so a builder taking
 * a plain number emits exactly the AST of its num() form.
 */
export function toNumExpr(v: NumArg): Expr {
  return typeof v === "number" ? { kind: "number", value: v } : v;
}

/**
 * Anything accepted where a condition is expected (feedback E3):
 * either a real condition, or a boolean expression — a boolean
 * variable, a boolean literal, or the result of a boolean-returning
 * function call, for example. A bare boolean expression is NOT a
 * valid Skript condition (probed against the real Skript 2.17.1:
 * `if {_t}:` and `if myBoolFn():` are parse errors), but the
 * comparison form parses and behaves correctly for function calls,
 * variables and while heads (`if pbool(true) is true:`,
 * `if {_t} is true:`, `while {_go} is true:`), so a boolean
 * expression is lowered at the API level by toCond() below to
 * `equals(expr, true)` — emitted as `<expr> is true`.
 */
export type CondLike = Cond | Expr;

/**
 * The kind names of every Cond variant. The Cond and Expr kind
 * unions are disjoint string sets (no kind name appears in both),
 * so membership in this set is a reliable discriminator between
 * a condition and an expression.
 */
const COND_KINDS: ReadonlySet<string> = condKinds();

/**
 * Normalize a CondLike to a Cond: a Cond passes through unchanged
 * (so existing programs emit byte-identical output), and an Expr
 * lowers to `equals(expr, true)`.
 */
export function toCond(c: CondLike): Cond {
  if (COND_KINDS.has(c.kind)) return c as Cond;
  return equals(c as Expr, { kind: "boolean", value: true });
}

/** Construct an equality condition: the two values are equal (texts compare case-insensitively). */
export function equals(left: Value, right: Value): Cond {
  return { kind: "equals", left: toExpr(left), right: toExpr(right) };
}

/** Brand property marking a typed function handle, so script() can unwrap it to its definition. */
export const FN_HANDLE_BRAND: unique symbol = Symbol("skript-ts.fnHandle");

export function isFnHandle(value: unknown): value is { definition: TopLevel } {
  return (
    typeof value === "function" &&
    (value as { [FN_HANDLE_BRAND]?: unknown })[FN_HANDLE_BRAND] === true
  );
}

/** Brand property marking a table handle, so script() can unwrap it to its definition. */
export const TABLE_HANDLE_BRAND: unique symbol = Symbol("skript-ts.tableHandle");

export function isTableHandle(value: unknown): value is { definition: TopLevel } {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { [TABLE_HANDLE_BRAND]?: unknown })[TABLE_HANDLE_BRAND] === true
  );
}

/** An event body in either form: the statement array, or a callback evaluated once at build time with the event's typed context. */
export type EventBody<C> = readonly Stmt[] | ((ctx: C) => readonly Stmt[]);

/** Evaluate a callback body against its context; an array body passes through unchanged. */
export function bodyOf<C>(body: EventBody<C>, ctx: C): readonly Stmt[] {
  return typeof body === "function" ? (body as (ctx: C) => readonly Stmt[])(ctx) : body;
}

// ---------------------------------------------------------------------------
// Core language (phase 16): filtered event forms, the clicked
// entity, and more events — pickup, drop, respawn, bed enter /
// leave.
//
// Filter design: Skript's filtered headers are literal type
// lists in the script text, not runtime expressions, so the TS
// API takes the type NAMES as plain strings (one name or an
// array) in a trailing options object whose keys name the
// header slots — { block } for "of <blocks>" on break/place,
// { victim, attacker } for "of <victims> by <attackers>" on
// damage, { block, entity, item } for "on <blocks/entities>
// with <items>" on clicks, { item } for "of <items>" on
// pickup/drop. An Expr-based filter would falsely promise that
// variables work in a header. Matching is by Skript type name —
// the same names typeOf() prints and item("...") literals use
// ("stone", "grass block", "zombie", "player"). Every slot
// present must match; a slot whose value the event lacks (an
// attacker filter on fall damage) never matches. Probed against
// the real Skript 2.17.1 (development log, phase 16): all of
// these header shapes parse — including a by-only damage filter
// and both orders of the click on/with combination — and the
// filters match by Bukkit entity/material type at runtime.
//
// The new events are the player forms, like Skript's bare
// headers: the bare "on pick up" / "on drop" do NOT fire for
// mobs (verified live — a zombie picking up wheat fired only
// Skript's explicit "entity pick up" variant). Phase 22 added
// those entity forms (onEntityPickup / onEntityDrop, below)
// and the fishing sub-events. Inside pickup/drop, eventItem()
// is the item stack involved and player() the picker/dropper.
// Respawn is NOT cancellable (Skript rejects "cancel event"
// inside it at parse time); bed enter is, bed leave is not.
// Inside the bed events eventBlock() is the bed.
// ---------------------------------------------------------------------------

/** A Skript type name ("stone", "zombie") or a list of names, for one event filter slot. */
export type TypeNameFilter = string | readonly string[];

/**
 * Header options for event builders that take no filter: the
 * handler priority (see EventPriority in ast.ts). Every event
 * builder accepts a priority — the filtered builders carry it
 * inside their filter object, the unfiltered ones take this
 * options object as their second parameter.
 */
export interface EventOptions {
  priority?: EventPriority;
}

const EVENT_PRIORITIES: readonly EventPriority[] = [
  "lowest",
  "low",
  "normal",
  "high",
  "highest",
  "monitor",
];

/** Validate a builder's priority option: one of the six level names (an unknown name is a Skript parse error, so it is rejected here instead). */
export function requirePriority(
  priority: EventPriority | undefined,
  what: string,
): EventPriority | undefined {
  if (priority === undefined) return undefined;
  if (!EVENT_PRIORITIES.includes(priority)) {
    throw new RangeError(
      `${what}: unknown event priority "${priority}" (expected one of ${EVENT_PRIORITIES.join(", ")})`,
    );
  }
  return priority;
}

/** Build an unfiltered event top-level, carrying the priority option when one was given. */
export function plainEvent(
  event: Extract<TopLevel, { kind: "event" }>["event"],
  body: readonly Stmt[],
  options: EventOptions | undefined,
  what: string,
): TopLevel {
  const priority = requirePriority(options?.priority, what);
  return priority === undefined
    ? { kind: "event", event, body }
    : { kind: "event", event, body, priority };
}

export function requireTypeNames(value: TypeNameFilter, slot: string): readonly string[] {
  const names = typeof value === "string" ? [value] : [...value];
  if (names.length === 0) {
    throw new RangeError(`event filter "${slot}" must name at least one type`);
  }
  for (const name of names) {
    if (typeof name !== "string" || name.trim() === "") {
      throw new RangeError(`event filter "${slot}" contains an empty type name`);
    }
  }
  return names;
}

export function requireFilterKeys(
  opts: object | undefined,
  allowed: readonly string[],
  what: string,
): void {
  if (opts === undefined) return;
  for (const key of Object.keys(opts)) {
    if (!allowed.includes(key)) {
      throw new RangeError(`${what} has no "${key}" filter slot`);
    }
  }
}

export function eventWithFilter(
  event:
    | "blockBreak"
    | "blockPlace"
    | "rightClick"
    | "leftClick"
    | "damage"
    | "death"
    | "pickup"
    | "drop"
    | "entityPickup"
    | "entityDrop"
    | "smelt"
    | "leavesDecay",
  body: readonly Stmt[],
  filter: EventFilter,
  priority?: EventPriority,
): TopLevel {
  const top: Extract<TopLevel, { kind: "event" }> = { kind: "event", event, body };
  if (Object.keys(filter).length !== 0) top.filter = filter;
  if (priority !== undefined) top.priority = priority;
  return top;
}

export const ITEM_TAG_KEY_PATTERN = /^[a-z0-9._-]+$/;

export function isExprValue(value: unknown): value is Expr {
  return (
    typeof value === "object" &&
    value !== null &&
    "kind" in value &&
    typeof (value as { kind?: unknown }).kind === "string"
  );
}

export function requireTimeoutSeconds(opts?: { timeoutSeconds?: number }): number | undefined {
  const value = opts?.timeoutSeconds;
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== "number" || !Number.isFinite(value) || value < 1 || value > 120) {
    throw new RangeError("timeoutSeconds must be a number between 1 and 120");
  }
  return value;
}

/** An entity type name in the form the runtimes take: "Cave_Spider" becomes "cave spider". */
export function requireEntityType(name: string): string {
  const canonical =
    typeof name === "string"
      ? name.trim().toLowerCase().replace(/_/g, " ").replace(/\s+/g, " ")
      : "";
  if (!/^[a-z][a-z0-9 ]*$/.test(canonical)) {
    throw new RangeError(`invalid entity type name: ${String(name)}`);
  }
  return canonical;
}
