import type { FeatureNodes } from "./features/nodes.js";

// The unions below are the features' parts put together. With "| never"
// TypeScript shows them by name in messages and hovers, not as a list of parts.

/** Represents a Skript expression value. */
export type Expr = FeatureNodes["expr"] | never;

/**
 * The argument record of an extension node. Expression slots hold
 * Expr nodes; literal slots hold plain JSON primitives (a list of
 * strings for "textListLiteral"). Absent optional slots are left out
 * of the record.
 */
export type ExtArgs = Readonly<
  Record<string, Expr | string | readonly string[] | number | boolean>
>;

declare const exprKindBrand: unique symbol;

/**
 * Phantom-branded expression types (feedback T1): the brand is
 * type-only — the runtime node is a plain Expr — but it lets
 * typed positions (defineFn handle parameters) reject a
 * wrong-kind expression at compile time, e.g. an entity
 * expression passed where a player is required (which otherwise
 * fails silently at runtime with an unset argument).
 */

/** An expression known to evaluate to a player. */
export type PlayerExpr = Expr & { readonly [exprKindBrand]: "player" };

/** An expression known to evaluate to an entity (a player qualifies). */
export type EntityExpr = Expr & { readonly [exprKindBrand]: "entity" | "player" };

/** An expression known to evaluate to a block. */
export type BlockExpr = Expr & { readonly [exprKindBrand]: "block" };

/** An expression known to evaluate to an item. */
export type ItemExpr = Expr & { readonly [exprKindBrand]: "item" };

/** An expression known to evaluate to a location. */
export type LocationExpr = Expr & { readonly [exprKindBrand]: "location" };

/** An expression known to evaluate to a number. */
export type NumExpr = Expr & { readonly [exprKindBrand]: "number" };

/** An expression known to evaluate to a boolean. */
export type BoolExpr = Expr & { readonly [exprKindBrand]: "boolean" };

/** An expression known to evaluate to a world. */
export type WorldExpr = Expr & { readonly [exprKindBrand]: "world" };

/** An expression known to evaluate to an inventory. */
export type InventoryExpr = Expr & { readonly [exprKindBrand]: "inventory" };

declare const itemListBrand: unique symbol;

/**
 * A list of items that only a loop or a builder for lists takes (itemsIn()). Not an Expr on purpose:
 * Skript cannot put it into a variable or a text, so set() and fmt() must not accept it.
 */
export interface ItemListExpr {
  readonly [itemListBrand]: "items" | "contents";
}

/** What is inside an item (contentsOf()): an ItemListExpr that itemCountIn() and hasItem() take as well. */
export interface ContentsExpr extends ItemListExpr {
  readonly [itemListBrand]: "contents";
}

/** An expression known to evaluate to a boss bar. */
export type BossBarExpr = Expr & { readonly [exprKindBrand]: "bossbar" };

/** An expression known to evaluate to a timespan. */
export type TimespanExpr = Expr & { readonly [exprKindBrand]: "timespan" };

/** An expression known to evaluate to a date. */
export type DateExpr = Expr & { readonly [exprKindBrand]: "date" };

/**
 * An expression carrying NO kind brand at all — neither a definite
 * brand nor a Maybe brand: variable reads, function calls, loop
 * values, command arguments and every other read whose value kind
 * the compiler cannot see. The two `?: never` brand slots are what
 * make the input types below work: a wrongly-branded expression
 * (an ItemExpr, a TextExpr, a NumExpr ...) has a brand value that
 * is not `never`, and a Maybe expression has a maybeKindBrand, so
 * neither is an UnbrandedExpr.
 */
export type UnbrandedExpr = Expr & {
  readonly [exprKindBrand]?: never;
  readonly [maybeKindBrand]?: never;
};

/**
 * Lenient kind-checked argument slots (feedback T1, full
 * rollout): a direct builder position whose value kind is fixed
 * by the construct's semantics accepts either an expression
 * branded with that kind or an unbranded expression (whose kind
 * the compiler cannot see — see UnbrandedExpr). A wrongly-branded
 * expression and a Maybe-branded expression are both rejected:
 * the first is a proven kind mismatch, the second may have no
 * value at runtime (assert presence with asPlayer / asEntity /
 * ... first). This is deliberately weaker than a defineFn handle
 * parameter, which stays definite-brand-only; the builder slots
 * historically accepted any Expr, and existing legitimate code
 * passes variable reads and call results through them.
 */
export type PlayerExprInput = PlayerExpr | UnbrandedExpr;

/** The entity counterpart of {@link PlayerExprInput} (a player qualifies). */
export type EntityExprInput = EntityExpr | UnbrandedExpr;

/** The block counterpart of {@link PlayerExprInput}. */
export type BlockExprInput = BlockExpr | UnbrandedExpr;

/** The item counterpart of {@link PlayerExprInput}. */
export type ItemExprInput = ItemExpr | UnbrandedExpr;

/** The location counterpart of {@link PlayerExprInput}. */
export type LocationExprInput = LocationExpr | UnbrandedExpr;

/** Where something is: a location, or an entity or a block, which mean where they are. */
export type PlaceExprInput = LocationExprInput | EntityExprInput | BlockExprInput;

/** The number counterpart of {@link PlayerExprInput}. */
export type NumExprInput = NumExpr | UnbrandedExpr;

/**
 * A number-argument position: a number expression, or a plain
 * JavaScript number. Builders normalize a plain number to the
 * `{ kind: "number", value }` node num() builds, so the AST, the
 * emitted .sk and the IR are identical either way — `location(1, 2, 3)`
 * and `location(num(1), num(2), num(3))` build the same node. Only
 * number slots widen this way: no other kind converts implicitly
 * (a plain string where a location is expected stays a type error).
 */
export type NumArg = NumExprInput | number;

/** The boolean counterpart of {@link PlayerExprInput}. */
export type BoolExprInput = BoolExpr | UnbrandedExpr;

/** The world counterpart of {@link PlayerExprInput}. */
export type WorldExprInput = WorldExpr | UnbrandedExpr;

/**
 * The inventory counterpart of {@link PlayerExprInput}, plus what has
 * an inventory: a player means their own, an entity (a villager, a
 * minecart with a chest) or a block (a chest) theirs. One without an
 * inventory acts like an expression with no value.
 */
export type InventoryExprInput = InventoryExpr | EntityExpr | BlockExpr | UnbrandedExpr;

/** An inventory to add items to or remove them from: an inventory value or a player. Skript does nothing for other entities and most blocks there; setSlot works for them. */
export type ChangeableInventoryExprInput = InventoryExpr | PlayerExpr | UnbrandedExpr;

/** The boss-bar counterpart of {@link PlayerExprInput}. */
export type BossBarExprInput = BossBarExpr | UnbrandedExpr;

/** The timespan counterpart of {@link PlayerExprInput}. */
export type TimespanExprInput = TimespanExpr | UnbrandedExpr;

/** The date counterpart of {@link PlayerExprInput}. */
export type DateExprInput = DateExpr | UnbrandedExpr;

declare const maybeKindBrand: unique symbol;

/**
 * Maybe-branded expression types (feedback T2): an event-context
 * value that exists in its event but may have NO value in a given
 * firing — the attacker of an environmental damage event, the
 * clicked block of an air click, the item of an empty hand. The
 * brand is type-only (the runtime node is the plain Expr, so the
 * emitted .sk and the IR are unchanged) and uses a DIFFERENT
 * symbol from the definite brands above on purpose: a Maybe type
 * does not carry `exprKindBrand`, so it is NOT assignable to the
 * definite branded types (a MaybeEntityExpr cannot fill a
 * defineFn `entity` parameter, which would otherwise fail
 * silently at runtime with an unset argument), while it IS still
 * an Expr, so generic positions (fmt parts, comparisons, isSet)
 * accept it directly. Presence is asserted with the existing
 * asPlayer / asEntity / ... identity casts, and branched on at
 * runtime with isSet(...) — the same division of labour as T1.
 */

/** An expression that may have no value (kind unspecified). */
export type MaybeExpr = Expr & { readonly [maybeKindBrand]: "value" };

/** An expression that evaluates to a player when it has a value. */
export type MaybePlayerExpr = Expr & { readonly [maybeKindBrand]: "player" };

/** An expression that evaluates to an entity when it has a value. */
export type MaybeEntityExpr = Expr & { readonly [maybeKindBrand]: "entity" };

/** An expression that evaluates to a block when it has a value. */
export type MaybeBlockExpr = Expr & { readonly [maybeKindBrand]: "block" };

/** An expression that evaluates to an item when it has a value. */
export type MaybeItemExpr = Expr & { readonly [maybeKindBrand]: "item" };

/** An expression that evaluates to a location when it has a value. */
export type MaybeLocationExpr = Expr & { readonly [maybeKindBrand]: "location" };

/**
 * Maybe counterparts of the T1 rollout brands (number / text /
 * world / inventory / boss bar / timespan / date). Same rule as
 * the original five: a Maybe type carries ONLY the maybeKindBrand
 * — never an exprKindBrand as well — so it is not assignable to
 * the definite branded types nor to the lenient `...Input` slots
 * (whose unbranded arm requires `maybeKindBrand?: never`). There
 * is deliberately no intersection type combining a definite brand
 * with a Maybe brand: presence is asserted with a cast, never
 * encoded as a double brand.
 */

/** An expression that evaluates to a number when it has a value. */
export type MaybeNumExpr = Expr & { readonly [maybeKindBrand]: "number" };

/** An expression that evaluates to a text when it has a value. */
export type MaybeTextExpr = Expr & { readonly [maybeKindBrand]: "text" };

/** An expression that evaluates to a boolean when it has a value. */
export type MaybeBoolExpr = Expr & { readonly [maybeKindBrand]: "boolean" };

/** An expression that evaluates to a world when it has a value. */
export type MaybeWorldExpr = Expr & { readonly [maybeKindBrand]: "world" };

/** An expression that evaluates to an inventory when it has a value. */
export type MaybeInventoryExpr = Expr & { readonly [maybeKindBrand]: "inventory" };

/** An expression that evaluates to a boss bar when it has a value. */
export type MaybeBossBarExpr = Expr & { readonly [maybeKindBrand]: "bossbar" };

/** An expression that evaluates to a timespan when it has a value. */
export type MaybeTimespanExpr = Expr & { readonly [maybeKindBrand]: "timespan" };

/** An expression that evaluates to a date when it has a value. */
export type MaybeDateExpr = Expr & { readonly [maybeKindBrand]: "date" };

/**
 * Represents a Skript text expression. Before the T1 full
 * rollout this was a structural Extract of the string / format
 * nodes, but that shape could not cover the other text-valued
 * nodes (chatMessage, nameOf, the file / placeholder readers,
 * the font-char node the resource-pack builders cast in), so it
 * is now the "text" kind brand like every other branded kind:
 * a text value is rejected by the other kinds' branded / ExprInput
 * slots, and text builders of every node kind return it.
 */
export type TextExpr = Expr & { readonly [exprKindBrand]: "text" };

/** The lenient text slot: a branded text or an unbranded expression (see PlayerExprInput). */
export type TextExprInput = TextExpr | UnbrandedExpr;

/** Represents a Skript condition. */
export type Cond = FeatureNodes["cond"] | never;

/** Represents a Skript variable expression. */
export type VariableExpr = Extract<Expr, { kind: "variable" }>;

/** Represents a whole-list variable expression ({name::*}). */
export type ListExpr = Extract<Expr, { kind: "variableList" }>;

/** Represents a local variable expression ({_name}). */
export type LocalVariableExpr = Extract<Expr, { kind: "localVariable" }>;

/** Represents a whole local-list variable expression ({_name::*}). */
export type LocalListExpr = Extract<Expr, { kind: "localVariableList" }>;

/** Any scalar variable expression: a global variable or a local one. */
export type ScalarVarExpr = VariableExpr | LocalVariableExpr;

/** Any whole-list variable expression: a global list or a local one. */
export type AnyListExpr = ListExpr | LocalListExpr;

/** Anything a set/delete statement can target: a scalar or a whole list, global or local. */
export type VarTarget = ScalarVarExpr | AnyListExpr;

/** Source position in the TypeScript file where a builder call was made. */
export interface SourceLoc {
  file: string;
  line: number;
  column: number;
}

/** Represents a Skript statement. */
export type Stmt = FeatureNodes["stmt"] | never;

/** Represents a Skript event kind. The ws, timer, httpResponse and placeholderRequest events are builtin extension events (src/api.ts). The block, click and damage kinds are core-language gameplay events (phase 14); pickup, drop, respawn and the bed kinds are phase 16; the inventory kinds are phase 17. Phase 22 generalized death (any entity, victim filter), added the entity pickup / drop forms, and split fishing into its state sub-events. The consume / craft / projectileHit / toggleSneak kinds are feedback batch D (both runtimes); swapHand is engine-only (no Skript header exists for it under any spelling). */
export type EventKind = FeatureNodes["event"] | never;

/**
 * A Skript event filter (phase 16): the type-name lists of the
 * filtered event forms — "on break of stone", "on damage of
 * player by zombie", "on right click on a villager with a
 * stick". A field is present only when that slot is filtered;
 * the handler runs only when every present slot matches the
 * event's actual value, compared by Skript type name (the name
 * typeOf would print). A slot whose value the event does not
 * have (an attacker filter on environmental damage, a block
 * filter on an air click) never matches. Slots by event:
 * - ofTypes: block break / place (the block), pickup / drop /
 *   entity pickup / entity drop (the item)
 * - victimTypes: damage and death (phase 22 — the death
 *   header carries ONLY this slot; the original rejects an
 *   attacker slot on death at parse time)
 * - attackerTypes: damage
 * - onTypes / onEntityTypes / withTypes: clicks (the clicked
 *   block / the clicked entity / the item in hand)
 */
export interface EventFilter {
  ofTypes?: readonly string[];
  victimTypes?: readonly string[];
  attackerTypes?: readonly string[];
  onTypes?: readonly string[];
  onEntityTypes?: readonly string[];
  withTypes?: readonly string[];
  /** Right clicks: which hand's events run the handler. Engine-only: Skript's click header has no slot for it. */
  hand?: ClickHand;
  /** Exhaust events, which exist only in the engine: what makes the player hungry. */
  reasons?: readonly string[];
  /** Block changes: the causes that run the handler. Engine-only, like the event. */
  causes?: readonly BlockChangeCause[];
}

/** Why the block of an onBlockChange() event changes. */
export type BlockChangeCause =
  /** A player breaks it. */
  | "break"
  /** A player has placed it. */
  | "place"
  /** A player fills or empties a bucket there. */
  | "bucket"
  /** Somebody jumps on farmland. */
  | "trample"
  /** A piston moves it, or something into its place. */
  | "piston"
  /** TNT, a creeper, a bed, ... destroys it. */
  | "explosion"
  /** A liquid flows into it. */
  | "flow"
  /** Fire starts there or burns it down. */
  | "fire"
  /** A dispenser empties a bucket on it, lights it, ... */
  | "dispenser"
  /** A tree or a big mushroom grows there, or bone meal grows something there. */
  | "growth"
  /** An enderman, falling sand, a sheep, a ravager, ... */
  | "entity";

/** The `hand` option of onRightClick(). */
export type ClickHand = "main" | "off" | "any";

/**
 * A handler priority (event cancellation / priority work,
 * 2026-11-13): the names are Bukkit's EventPriority levels,
 * spelled the way Skript's `with priority <level>` header suffix
 * spells them. Handlers for one event run from the lowest slot
 * to monitor; a handler with NO priority declared dispatches in
 * the HIGH slot, not the normal one (probed r7 — only an
 * explicit "normal" lands in the normal slot). Probed against
 * the real Skript 2.17.1: the suffix
 * comes AFTER any filter slots ("on damage of zombie with
 * priority highest"), an unknown level name is a parse error,
 * and a `priority:` section line inside the body does not
 * exist (also a parse error).
 */
export type EventPriority = "lowest" | "low" | "normal" | "high" | "highest" | "monitor";

/** Represents a Skript top-level declaration. */
export type TopLevel =
  // `filter` is set only for filtered gameplay events (phase 16).
  // `priority` is set only when the builder was given one
  // (cancellation / priority work, 2026-11-13); absent dispatches
  // in the high slot under both runtimes (probed r7).
  | {
      kind: "event";
      event: EventKind;
      body: readonly Stmt[];
      filter?: EventFilter;
      priority?: EventPriority;
      loc?: SourceLoc;
    }
  | FeatureNodes["top"];

/** Represents a Skript script. */
export interface Script {
  kind: "script";
  body: readonly TopLevel[];
  /**
   * Declared load order (feedback B4), set via the loadOrder()
   * builder. The engine loads scripts in ascending order
   * (undeclared = 0, ties broken by relative path); Skript
   * mode cannot express it — Skript loads .sk files in
   * filename order — so it only exists in the IR.
   */
  loadOrder?: number;
}
