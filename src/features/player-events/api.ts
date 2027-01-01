import type {
  BlockExpr,
  Cond,
  InventoryExpr,
  ItemExpr,
  PlayerExpr,
  Stmt,
  TextExpr,
  TopLevel,
} from "../../ast.js";
import type { EventBody, EventOptions, Value } from "../../builder.js";
import { bodyOf, plainEvent, toExpr, withLoc } from "../../builder.js";
import { eventBlock, eventItem } from "../event-values/api.js";
import { eventInventory } from "../inventories/api.js";
import { player } from "../values/api.js";

/** Construct a chat message expression. */
export function chatMessage(): TextExpr {
  return { kind: "chatMessage" } as TextExpr;
}

/**
 * Construct a set-join-message statement (engine-only): replaces the
 * "<name> joined the game" line that the server sends to everyone.
 * null sends no line. A text with no value (an unset variable)
 * changes nothing. It works in onJoin and onFirstJoin before any
 * wait; anywhere else, functions included, it does nothing. The text
 * goes through the same showing path as send.
 */
export function setJoinMessage(text: Value | null): Stmt {
  return withLoc({ kind: "setJoinMessage", ...(text === null ? {} : { text: toExpr(text) }) });
}

/**
 * Construct a set-quit-message statement (engine-only): like
 * setJoinMessage, for the "<name> left the game" line, in onQuit.
 */
export function setQuitMessage(text: Value | null): Stmt {
  return withLoc({ kind: "setQuitMessage", ...(text === null ? {} : { text: toExpr(text) }) });
}

// ---------------------------------------------------------------------------
// Typed event contexts (feedback T2): every event builder also
// accepts a callback body, `(ctx) => Stmt[]`, as an ADDITIVE
// alternative to the statement-array form. The callback is
// evaluated once at build time and the statements it returns go
// through the exact same path as the array form — the AST, the
// emitted .sk and the IR are identical (pinned by
// tests/eventctx.test.ts). The difference is purely at the type
// level: ctx carries ONLY the context accessors that exist in
// that event, each returning the same expression node as the
// free function of the same name, so using a context value the
// event does not have (player() inside onDamage, whose Skript
// form is a parse error) is a compile error instead. Accessors
// whose value may be absent in a firing (the attacker of an
// environmental damage event, the block of an air click) return
// the Maybe-branded types from ast.ts: they still work in
// generic Expr positions and with isSet(), but cannot fill a
// definite branded slot (a defineFn player / entity / block /
// item parameter) without an explicit asPlayer / asEntity /
// asBlock / asItem assertion. Generic expressions (variables,
// function calls, arithmetic, ...) are unaffected: a callback
// body uses the free functions for everything that is not an
// event-context value, exactly like the array form.
// ---------------------------------------------------------------------------

/** The context of a player-only event with no other event values (join, first join, quit, respawn, toggle sneak). */
export interface PlayerCtx {
  player(): PlayerExpr;
}

/** The context of an onChat handler. */
export interface ChatCtx {
  player(): PlayerExpr;
  chatMessage(): TextExpr;
}

/** The context of the bed events: eventBlock is the bed. */
export interface BedCtx {
  player(): PlayerExpr;
  eventBlock(): BlockExpr;
}

/** The context of an onConsume handler. */
export interface ConsumeCtx {
  player(): PlayerExpr;
  eventItem(): ItemExpr;
}

/** The context of an onCraft handler. */
export interface CraftCtx {
  player(): PlayerExpr;
  eventItem(): ItemExpr;
  eventInventory(): InventoryExpr;
}

/** The context of an onSwapHand handler: eventItem is the item moving into the main hand. */
export interface SwapHandCtx {
  player(): PlayerExpr;
  eventItem(): ItemExpr;
}

/** The context of an onToggleSprint handler: sprintStarts tells the start from the end. */
export interface ToggleSprintCtx {
  player(): PlayerExpr;
  sprintStarts(): Cond;
}

const playerCtx: PlayerCtx = { player: () => player() };

const chatCtx: ChatCtx = { player: () => player(), chatMessage: () => chatMessage() };

const bedCtx: BedCtx = { player: () => player(), eventBlock: () => eventBlock() };

const consumeCtx: ConsumeCtx = { player: () => player(), eventItem: () => eventItem() };

const craftCtx: CraftCtx = {
  player: () => player(),
  eventItem: () => eventItem(),
  eventInventory: () => eventInventory(),
};

const toggleSprintCtx: ToggleSprintCtx = {
  player: () => player(),
  sprintStarts: () => sprintStarts(),
};

const swapHandCtx: SwapHandCtx = { player: () => player(), eventItem: () => eventItem() };

/** Construct an on-join event. */
export function onJoin(body: readonly Stmt[], options?: EventOptions): TopLevel;

export function onJoin(body: (ctx: PlayerCtx) => readonly Stmt[], options?: EventOptions): TopLevel;

export function onJoin(body: EventBody<PlayerCtx>, options?: EventOptions): TopLevel {
  return withLoc(plainEvent("join", bodyOf(body, playerCtx), options, "onJoin"));
}

/** Construct an on-first-join event. */
export function onFirstJoin(body: readonly Stmt[], options?: EventOptions): TopLevel;

export function onFirstJoin(
  body: (ctx: PlayerCtx) => readonly Stmt[],
  options?: EventOptions,
): TopLevel;

export function onFirstJoin(body: EventBody<PlayerCtx>, options?: EventOptions): TopLevel {
  return withLoc(plainEvent("firstJoin", bodyOf(body, playerCtx), options, "onFirstJoin"));
}

/** Construct an on-quit event. */
export function onQuit(body: readonly Stmt[], options?: EventOptions): TopLevel;

export function onQuit(body: (ctx: PlayerCtx) => readonly Stmt[], options?: EventOptions): TopLevel;

export function onQuit(body: EventBody<PlayerCtx>, options?: EventOptions): TopLevel {
  return withLoc(plainEvent("quit", bodyOf(body, playerCtx), options, "onQuit"));
}

/** Construct an on-chat event. */
export function onChat(body: readonly Stmt[], options?: EventOptions): TopLevel;

export function onChat(body: (ctx: ChatCtx) => readonly Stmt[], options?: EventOptions): TopLevel;

export function onChat(body: EventBody<ChatCtx>, options?: EventOptions): TopLevel {
  return withLoc(plainEvent("chat", bodyOf(body, chatCtx), options, "onChat"));
}

/** Construct an on-respawn event: a player respawns after death. Not cancellable. */
export function onRespawn(body: readonly Stmt[], options?: EventOptions): TopLevel;

export function onRespawn(
  body: (ctx: PlayerCtx) => readonly Stmt[],
  options?: EventOptions,
): TopLevel;

export function onRespawn(body: EventBody<PlayerCtx>, options?: EventOptions): TopLevel {
  return withLoc(plainEvent("respawn", bodyOf(body, playerCtx), options, "onRespawn"));
}

/** Construct an on-bed-enter event: a player gets into a bed. eventBlock() is the bed; the event is cancellable. */
export function onBedEnter(body: readonly Stmt[], options?: EventOptions): TopLevel;

export function onBedEnter(
  body: (ctx: BedCtx) => readonly Stmt[],
  options?: EventOptions,
): TopLevel;

export function onBedEnter(body: EventBody<BedCtx>, options?: EventOptions): TopLevel {
  return withLoc(plainEvent("bedEnter", bodyOf(body, bedCtx), options, "onBedEnter"));
}

/** Construct an on-bed-leave event: a player gets out of a bed. eventBlock() is the bed; the event is not cancellable. */
export function onBedLeave(body: readonly Stmt[], options?: EventOptions): TopLevel;

export function onBedLeave(
  body: (ctx: BedCtx) => readonly Stmt[],
  options?: EventOptions,
): TopLevel;

export function onBedLeave(body: EventBody<BedCtx>, options?: EventOptions): TopLevel {
  return withLoc(plainEvent("bedLeave", bodyOf(body, bedCtx), options, "onBedLeave"));
}

// ---------------------------------------------------------------------------
// More events (feedback batch D): consume, craft, projectile
// hit, toggle sneak, and the engine-only swap-hand event. The
// five core headers were probed live against the real Skript
// 2.17.1 ("on consume:", "on craft:", "on inventory drag:",
// "on projectile hit:", "on toggle sneak:" all parse); the
// swap-hand event exists under NO spelling in the original
// (on swap hand / on item swap / on hand swap / on swap /
// on offhand swap all rejected), so onSwapHand is engine-only
// and scripts using it deploy IR-only, per the established
// ENGINE_ONLY_EVENTS mechanism.
//
// Event values, by Bukkit event:
// - consume (PlayerItemConsumeEvent): player(), eventItem()
//   is the consumed stack. Cancellable — cancelling leaves
//   the item uneaten.
// - craft (CraftItemEvent): player() is the clicking player,
//   eventItem() is the crafted result, eventInventory() is
//   the crafting inventory. Cancellable.
// - projectile hit (ProjectileHitEvent): attacker() is the
//   shooter when it is an entity (no value for a dispenser
//   shot), victim() the hit entity (no value for a block
//   hit), eventBlock() the hit block (no value for an entity
//   hit). NOT cancellable in Bukkit, so no cancellable is
//   packed — a cancelEvent() in the handler is a no-op, the
//   onRespawn precedent.
// - toggle sneak (PlayerToggleSneakEvent): player().
//   Cancellable — cancelling keeps the previous sneak state.
// - swap hand (PlayerSwapHandItemsEvent, engine-only):
//   player(), eventItem() is the item moving INTO the main
//   hand. Cancellable.
// ---------------------------------------------------------------------------

/** Construct an on-consume event: a player consumes an item (eats, drinks). eventItem() is the consumed stack; the event is cancellable. */
export function onConsume(body: readonly Stmt[], options?: EventOptions): TopLevel;

export function onConsume(
  body: (ctx: ConsumeCtx) => readonly Stmt[],
  options?: EventOptions,
): TopLevel;

export function onConsume(body: EventBody<ConsumeCtx>, options?: EventOptions): TopLevel {
  return withLoc(plainEvent("consume", bodyOf(body, consumeCtx), options, "onConsume"));
}

/** Construct an on-craft event: a player takes a crafted result out of a crafting inventory. eventItem() is the result, eventInventory() the crafting inventory; the event is cancellable. */
export function onCraft(body: readonly Stmt[], options?: EventOptions): TopLevel;

export function onCraft(body: (ctx: CraftCtx) => readonly Stmt[], options?: EventOptions): TopLevel;

export function onCraft(body: EventBody<CraftCtx>, options?: EventOptions): TopLevel {
  return withLoc(plainEvent("craft", bodyOf(body, craftCtx), options, "onCraft"));
}

/** Construct a toggle-sneak event: a player starts or stops sneaking. The event is cancellable. */
export function onToggleSneak(body: readonly Stmt[], options?: EventOptions): TopLevel;

export function onToggleSneak(
  body: (ctx: PlayerCtx) => readonly Stmt[],
  options?: EventOptions,
): TopLevel;

export function onToggleSneak(body: EventBody<PlayerCtx>, options?: EventOptions): TopLevel {
  return withLoc(plainEvent("toggleSneak", bodyOf(body, playerCtx), options, "onToggleSneak"));
}

/** Construct a toggle-sprint event: a player starts or stops sprinting; sprintStarts() tells which. Cancelling keeps the state the server had. ENGINE-ONLY. */
export function onToggleSprint(body: readonly Stmt[], options?: EventOptions): TopLevel;

export function onToggleSprint(
  body: (ctx: ToggleSprintCtx) => readonly Stmt[],
  options?: EventOptions,
): TopLevel;

export function onToggleSprint(body: EventBody<ToggleSprintCtx>, options?: EventOptions): TopLevel {
  return withLoc(
    plainEvent("toggleSprint", bodyOf(body, toggleSprintCtx), options, "onToggleSprint"),
  );
}

/** Test, in onToggleSprint, whether the player starts sprinting; false when they stop. isSprinting() still has the old state there. ENGINE-ONLY. */
export function sprintStarts(): Cond {
  return { kind: "sprintStarts" };
}

/** Construct a swap-hand event: a player swaps their main-hand and off-hand items. eventItem() is the item moving into the main hand; the event is cancellable. ENGINE-ONLY: Skript has no swap-hand event under any spelling, so scripts using it deploy IR-only. */
export function onSwapHand(body: readonly Stmt[], options?: EventOptions): TopLevel;

export function onSwapHand(
  body: (ctx: SwapHandCtx) => readonly Stmt[],
  options?: EventOptions,
): TopLevel;

export function onSwapHand(body: EventBody<SwapHandCtx>, options?: EventOptions): TopLevel {
  return withLoc(plainEvent("swapHand", bodyOf(body, swapHandCtx), options, "onSwapHand"));
}
