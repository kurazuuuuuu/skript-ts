import type {
  BossBarExpr,
  BossBarExprInput,
  Cond,
  Expr,
  NumArg,
  NumExpr,
  PlayerExprInput,
  Stmt,
  TextExpr,
  TextExprInput,
  VarTarget,
} from "../../ast.js";
import { toNumExpr, withLoc } from "../../builder.js";
import type { BossBarColorName, BossBarFlagName, BossBarStyleName } from "./ast.js";

export type { BossBarColorName, BossBarStyleName, BossBarFlagName } from "./ast.js";

const BOSS_BAR_COLOR_NAMES: ReadonlySet<string> = new Set([
  "pink",
  "blue",
  "red",
  "green",
  "yellow",
  "purple",
  "white",
]);

const BOSS_BAR_STYLE_NAMES: ReadonlySet<string> = new Set([
  "solid",
  "6 notches",
  "10 notches",
  "12 notches",
  "20 notches",
]);

const BOSS_BAR_FLAG_NAMES: ReadonlySet<string> = new Set([
  "darkenSky",
  "createFog",
  "playBossMusic",
]);

/**
 * Construct a boss bar creation expression (`a boss bar`, `a
 * <color> boss bar`, `a bossbar with title <title>`, or `a
 * <color> bossbar with title <title>`): a new bar value with
 * an empty title, progress 1, white color and a solid style
 * unless the options say otherwise. Store it in a LOCAL
 * variable and add viewers to show it: a bar cannot be saved,
 * and the original rejects storing one in a persistent
 * variable at load time. For a persistent bar, see
 * keyedBossBar below.
 */
export function bossBar(options: { title?: Expr; color?: BossBarColorName } = {}): BossBarExpr {
  if (options.color !== undefined && !BOSS_BAR_COLOR_NAMES.has(options.color)) {
    throw new RangeError(`invalid boss bar color name: ${String(options.color)}`);
  }
  return {
    kind: "bossBar",
    ...(options.title !== undefined ? { title: options.title } : {}),
    ...(options.color !== undefined ? { color: options.color } : {}),
  } as BossBarExpr;
}

/** Construct a set-boss-bar-title statement (`set title of <bar> to <title>`). */
export function setBossBarTitle(bar: BossBarExprInput, title: Expr): Stmt {
  return withLoc({ kind: "setBossBarTitle", bar, title });
}

/** Construct a set-boss-bar-color statement (`set color of <bar> to <name>`): the color is a literal name. */
export function setBossBarColor(bar: BossBarExprInput, name: BossBarColorName): Stmt {
  if (!BOSS_BAR_COLOR_NAMES.has(name)) {
    throw new RangeError(`invalid boss bar color name: ${String(name)}`);
  }
  return withLoc({ kind: "setBossBarColor", bar, name });
}

/** Construct a set-boss-bar-progress statement (`set progress of <bar> to <value>`): the value is a fraction (1 is full); the original clamps it to 0..1. */
export function setBossBarProgress(bar: BossBarExprInput, value: NumArg): Stmt {
  return withLoc({ kind: "setBossBarProgress", bar, value: toNumExpr(value) });
}

/** Construct an add-boss-bar-viewer statement (`add <viewer> to viewers of <bar>`): show the bar to a player. */
export function addBossBarViewer(bar: BossBarExprInput, viewer: PlayerExprInput): Stmt {
  return withLoc({ kind: "addBossBarViewer", bar, viewer });
}

/** Construct a remove-boss-bar-viewer statement (`remove <viewer> from viewers of <bar>`): stop showing the bar to a player. */
export function removeBossBarViewer(bar: BossBarExprInput, viewer: PlayerExprInput): Stmt {
  return withLoc({ kind: "removeBossBarViewer", bar, viewer });
}

/** Construct a boss bar title expression: the bar's current title text (`title of %bossbar%`). */
export function bossBarTitleOf(bar: BossBarExprInput): TextExpr {
  return { kind: "bossBarTitleOf", bar } as TextExpr;
}

/** Construct a boss bar progress expression: the bar's current progress as a fraction (`progress of %bossbar%`; 1 is full). */
export function bossBarProgressOf(bar: BossBarExprInput): NumExpr {
  return { kind: "bossBarProgressOf", bar } as NumExpr;
}

/**
 * Construct a keyed boss bar creation expression (`a keyed boss
 * bar with key <key>`, with optional color and `with title`
 * clauses): evaluating it REPLACES any bar stored under the key
 * with a fresh one (empty title, progress 0) in the server's
 * persistent boss bar storage. Unlike a plain bar, a keyed bar
 * CAN be stored in a persistent variable.
 */
export function keyedBossBar(
  key: TextExprInput,
  options: { title?: Expr; color?: BossBarColorName } = {},
): BossBarExpr {
  if (options.color !== undefined && !BOSS_BAR_COLOR_NAMES.has(options.color)) {
    throw new RangeError(`invalid boss bar color name: ${String(options.color)}`);
  }
  return {
    kind: "keyedBossBar",
    key,
    ...(options.title !== undefined ? { title: options.title } : {}),
    ...(options.color !== undefined ? { color: options.color } : {}),
  } as BossBarExpr;
}

/** Construct a keyed boss bar fetch expression (`boss bar with key <key>`): the bar stored under the key, or no value when the key has no bar. Fetching never creates a bar. */
export function keyedBossBarOf(key: TextExprInput): BossBarExpr {
  return { kind: "keyedBossBarOf", key } as BossBarExpr;
}

/** Construct a boss bar key expression (`boss bar key of <bar>`): the full `namespace:key` text of a keyed bar; not set for a plain bar. */
export function bossBarKeyOf(bar: BossBarExprInput): TextExpr {
  return { kind: "bossBarKeyOf", bar } as TextExpr;
}

/** Construct a boss bar style expression (`style of <bar>`): the style as text — "solid" or "N segments". */
export function bossBarStyleOf(bar: BossBarExprInput): TextExpr {
  return { kind: "bossBarStyleOf", bar } as TextExpr;
}

/** Construct the section boss bar expression (`event-bossbar`): the bar being created inside a createBossBarSection body. Only meaningful there. */
export function eventBossBar(): BossBarExpr {
  return { kind: "eventBossBar" } as BossBarExpr;
}

/** Construct a delete-keyed-boss-bar statement (`delete boss bar with key <key>`): remove the bar stored under the key. A missing key is a silent no-op. */
export function deleteKeyedBossBar(key: TextExprInput): Stmt {
  return withLoc({ kind: "deleteKeyedBossBar", key });
}

/** Construct a set-boss-bar-style statement (`set style of <bar> to <style>`): the style is a literal name. */
export function setBossBarStyle(bar: BossBarExprInput, style: BossBarStyleName): Stmt {
  if (!BOSS_BAR_STYLE_NAMES.has(style)) {
    throw new RangeError(`invalid boss bar style name: ${String(style)}`);
  }
  return withLoc({ kind: "setBossBarStyle", bar, style });
}

/** Construct a set-boss-bar-flag statement (`make <bar> darken the sky` / `create fog` / `play boss music`, or `make <bar> no longer ...` when enabled is false). */
export function setBossBarFlag(
  bar: BossBarExprInput,
  flag: BossBarFlagName,
  enabled: boolean,
): Stmt {
  if (!BOSS_BAR_FLAG_NAMES.has(flag)) {
    throw new RangeError(`invalid boss bar flag name: ${String(flag)}`);
  }
  return withLoc({ kind: "setBossBarFlag", bar, flag, enabled });
}

/** Construct a boss-bar-darkens-the-sky condition (`<bar> darkens the sky`). */
export function bossBarDarkensSky(bar: BossBarExprInput): Cond {
  return { kind: "bossBarDarkensSky", bar };
}

/** Construct a boss-bar-creates-fog condition (`<bar> creates fog`). */
export function bossBarCreatesFog(bar: BossBarExprInput): Cond {
  return { kind: "bossBarCreatesFog", bar };
}

/** Construct a boss-bar-plays-boss-music condition (`<bar> plays boss music`). */
export function bossBarPlaysBossMusic(bar: BossBarExprInput): Cond {
  return { kind: "bossBarPlaysBossMusic", bar };
}

/**
 * Construct a boss bar section creation statement (`set <target>
 * to a [keyed] boss bar [with key <key>]:` plus an indented
 * body): create a bar and run the body with the new bar
 * available as eventBossBar(). With `key` the bar is keyed (the
 * create resets any bar stored under the key); the body
 * typically sets the title, progress, style and flags on
 * eventBossBar().
 */
export function createBossBarSection(
  target: VarTarget,
  body: readonly Stmt[],
  options: { key?: Expr; color?: BossBarColorName } = {},
): Stmt {
  if (options.color !== undefined && !BOSS_BAR_COLOR_NAMES.has(options.color)) {
    throw new RangeError(`invalid boss bar color name: ${String(options.color)}`);
  }
  return withLoc({
    kind: "createBossBarSection",
    target,
    ...(options.key !== undefined ? { key: options.key } : {}),
    ...(options.color !== undefined ? { color: options.color } : {}),
    body: [...body],
  });
}
