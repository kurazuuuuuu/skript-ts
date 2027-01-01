import type {
  Cond,
  EntityExpr,
  EntityExprInput,
  Expr,
  ItemExprInput,
  LocationExprInput,
  NumArg,
  Stmt,
  TextExpr,
  TextExprInput,
  TimespanExprInput,
} from "../../ast.js";
import { withLoc } from "../../builder.js";
import { defineBuiltins } from "../../extension.js";
import { numberArg, tagArg, textArg } from "./args.js";
import type {
  DisplayBillboard,
  DisplayProp,
  DisplayTextAlign,
  ItemDisplayTransform,
} from "./ast.js";

export type { DisplayBillboard, DisplayTextAlign, ItemDisplayTransform } from "./ast.js";

// ---------------------------------------------------------------------------
// Display entities: floating texts, blocks and items that can be moved,
// turned and scaled smoothly. Skript 2.17.1 has syntax for all of it, so
// scripts run in both modes; docs/reference/displays.md has the semantics
// and how displays behave across restarts and chunk unloads.
// ---------------------------------------------------------------------------

/** Three components, or one number for all three. */
export type DisplayVector = readonly [x: NumArg, y: NumArg, z: NumArg];

/** A turn around an axis: "x", "y", "z" or any direction, by an angle in degrees. */
export interface DisplayRotation {
  axis: "x" | "y" | "z" | readonly [x: number, y: number, z: number];
  degrees: NumArg;
}

/** A length of time: a number of ticks, or a timespan. */
export type DisplayDuration = number | TimespanExprInput;

/** "#RRGGBB", "#RRGGBBAA" (the last two digits are the opacity) or "transparent". */
export type DisplayColor = `#${string}` | "transparent";

/** How the shown text, block or item is placed relative to the display's position. */
export interface DisplayTransform {
  /** Size per axis, or one number for all three (default 1). */
  scale?: NumArg | DisplayVector;
  /** Shift in blocks. A block display starts at its corner, so [-0.5, -0.5, -0.5] centers it. */
  translation?: DisplayVector;
  /** Turns the scaled shape. */
  rotation?: DisplayRotation;
  /** Turns the shape before it is scaled. */
  rightRotation?: DisplayRotation;
}

/** What every display has. */
export interface DisplayOptions extends DisplayTransform {
  /** Which way the display turns to the viewer (default "fixed": it does not). */
  billboard?: DisplayBillboard;
  /** Direction in degrees, like a player's: 0 faces south, 90 west. */
  yaw?: NumArg;
  pitch?: NumArg;
  /** Light levels from 0 to 15 to be drawn with, or "world" for the light at its place (the default). */
  brightness?: { block: NumArg; sky: NumArg } | "world";
  /** How far away it is seen, as a factor of 64 blocks (default 1). */
  viewRange?: NumArg;
  /** Size and darkness of the shadow on the ground (default 0 and 1). */
  shadowRadius?: NumArg;
  shadowStrength?: NumArg;
  /** Whether it has a glowing outline, seen through walls (default false). */
  glowing?: boolean;
  /** The color of the outline: "#RRGGBB", or "team" for the color of its scoreboard team (the default). */
  glowColor?: `#${string}` | "team";
  /** How long a teleport takes on the screen, up to 59 ticks (default 0). */
  teleportDuration?: DisplayDuration;
  /** A scoreboard tag to add, to find the display with displayTagged(). */
  tag?: string | TextExprInput;
  /** Whether it is saved with its chunk (default true). False: it is gone when the chunk unloads or the server stops. */
  persistent?: boolean;
}

/** What only text displays have. */
export interface TextDisplayOptions extends DisplayOptions {
  /** The color behind the text (default "#00000040"). */
  background?: DisplayColor;
  /** From 0 to 255 (default 255). The client draws 0 to 3 as opaque, and nothing from 4 to 26. */
  opacity?: NumArg;
  textShadow?: boolean;
  /** Whether the text shows through blocks (default false). */
  seeThrough?: boolean;
  align?: DisplayTextAlign;
  /** The width in pixels at which a line wraps (default 200). */
  lineWidth?: NumArg;
}

/** What only item displays have. */
export interface ItemDisplayOptions extends DisplayOptions {
  /** The model position the item is shown in (default "none"). */
  itemTransform?: ItemDisplayTransform;
}

/** What setDisplay() can change. A property the display does not have is left out. */
export interface DisplayChanges extends TextDisplayOptions, ItemDisplayOptions {
  text?: string | TextExprInput;
  block?: string;
  item?: ItemExprInput;
}

/** What the client interpolates: the end state, and the time to reach it. */
export interface DisplayAnimation extends DisplayTransform {
  over: DisplayDuration;
  /** The wait before the start (default 0). */
  delay?: DisplayDuration;
  shadowRadius?: NumArg;
  shadowStrength?: NumArg;
  background?: DisplayColor;
  opacity?: NumArg;
}

/** The displays displaysTagged() finds. */
export type DisplayListExpr = Extract<Expr, { kind: "displaysTagged" }>;

/** One display, or several: the result of displaysTagged() or a list variable. */
export type DisplayTarget = EntityExprInput | DisplayListExpr;

const displays = defineBuiltins({
  statements: {
    hideDisplay: { args: { target: "any" } },
    showDisplay: { args: { target: "any" } },
  },
});

const BILLBOARDS: readonly DisplayBillboard[] = ["fixed", "vertical", "horizontal", "center"];
const ALIGNMENTS: readonly DisplayTextAlign[] = ["left", "center", "right"];
const ITEM_TRANSFORMS: readonly ItemDisplayTransform[] = [
  "none",
  "ground",
  "fixed",
  "gui",
  "head",
  "first person left hand",
  "first person right hand",
  "third person left hand",
  "third person right hand",
];

/** The most ticks a teleport can take (Minecraft's limit). */
const MAX_TELEPORT_TICKS = 59;

function oneOf<T extends string>(what: string, value: T, allowed: readonly T[]): T {
  if (!allowed.includes(value)) {
    throw new RangeError(
      `invalid display ${what}: ${String(value)} (one of ${allowed.join(", ")})`,
    );
  }
  return value;
}

const numberIn = (what: string, value: NumArg, min: number, max: number, whole?: boolean): Expr =>
  numberArg(`display ${what}`, value, min, max, whole);

const anyNumber = (what: string, value: NumArg): Expr => numberIn(what, value, -Infinity, Infinity);

function duration(what: string, value: DisplayDuration, max = Infinity): Expr {
  if (typeof value !== "number") return value;
  numberIn(what, value, 0, max, true);
  return { kind: "timespan", amount: value, unit: "ticks" };
}

function vector(
  what: "scale" | "translation",
  value: NumArg | DisplayVector,
): Extract<DisplayProp, { prop: "scale" | "translation" }> {
  if (!Array.isArray(value)) return { prop: what, x: anyNumber(what, value as NumArg) };
  const parts = (value as DisplayVector).map((part) => anyNumber(what, part));
  if (parts.length !== 3) throw new RangeError(`display ${what} must have three components`);
  return { prop: what, x: parts[0]!, y: parts[1]!, z: parts[2]! };
}

function rotation(
  prop: "leftRotation" | "rightRotation",
  value: DisplayRotation,
): Extract<DisplayProp, { prop: "leftRotation" | "rightRotation" }> {
  const { axis } = value;
  const direction =
    axis === "x" ? [1, 0, 0] : axis === "y" ? [0, 1, 0] : axis === "z" ? [0, 0, 1] : axis;
  const [x, y, z] = Array.isArray(direction) ? (direction as readonly number[]) : [];
  const length = Math.hypot(x ?? NaN, y ?? NaN, z ?? NaN);
  if (!(length > 0 && length < Infinity)) {
    throw new RangeError(
      `display rotation axis must be "x", "y", "z" or a direction other than [0, 0, 0], got ${JSON.stringify(axis)}`,
    );
  }
  // Six decimals are more than the client's floats keep, and never print
  // with an exponent, which Skript cannot read. "+ 0" turns -0 into 0.
  const unit = (n?: number): number => Math.round(((n ?? 0) / length) * 1e6) / 1e6 + 0;
  return {
    prop,
    degrees: anyNumber("rotation", value.degrees),
    axis: [unit(x), unit(y), unit(z)],
  };
}

const COLOR_PATTERN = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})?$/i;

function background(color: DisplayColor): Extract<DisplayProp, { prop: "background" }> {
  const m = COLOR_PATTERN.exec(color === "transparent" ? "#00000000" : color);
  if (m === null) {
    throw new RangeError(
      `display background must be "#RRGGBB", "#RRGGBBAA" or "transparent", got ${String(color)}`,
    );
  }
  const [red, green, blue, alpha] = [m[1]!, m[2]!, m[3]!, m[4] ?? "ff"].map((h) => parseInt(h, 16));
  return { prop: "background", red: red!, green: green!, blue: blue!, alpha: alpha! };
}

const BLOCK_PATTERN =
  /^(?:minecraft:)?([a-z0-9_]+)(?:\[([a-z0-9_]+=[a-z0-9_]+(?:,[a-z0-9_]+=[a-z0-9_]+)*)\])?$/;

/** A block state in one form: "Oak Stairs[facing=east]" -> "minecraft:oak_stairs[facing=east]". */
function blockState(block: string): string {
  const m = BLOCK_PATTERN.exec(
    String(block)
      .trim()
      .toLowerCase()
      .replace(/\s*([[\],=;])\s*/g, "$1")
      .replace(/ +/g, "_"),
  );
  if (m === null) {
    throw new RangeError(
      `invalid block for a display: ${String(block)} (for example "stone" or "oak_stairs[facing=east,half=top]")`,
    );
  }
  return `minecraft:${m[1]}${m[2] === undefined ? "" : `[${m[2]}]`}`;
}

function glowColor(color: string): Extract<DisplayProp, { prop: "glowColor" }> {
  if (color === "team") return { prop: "glowColor", value: null };
  const m = COLOR_PATTERN.exec(color);
  if (m === null || m[4] !== undefined) {
    throw new RangeError(`display glow color must be "#RRGGBB" or "team", got ${String(color)}`);
  }
  const [red, green, blue] = [m[1]!, m[2]!, m[3]!].map((h) => parseInt(h, 16));
  return { prop: "glowColor", value: { red: red!, green: green!, blue: blue! } };
}

/** The properties of an options object, in the order they are applied. */
function propsOf(o: DisplayChanges & Partial<DisplayAnimation>): DisplayProp[] {
  const props: DisplayProp[] = [];
  if (o.text !== undefined) props.push({ prop: "text", value: textArg(o.text) });
  if (o.block !== undefined) props.push({ prop: "block", value: blockState(o.block) });
  if (o.item !== undefined) props.push({ prop: "item", value: o.item });
  if (o.billboard !== undefined) {
    props.push({ prop: "billboard", value: oneOf("billboard", o.billboard, BILLBOARDS) });
  }
  if (o.yaw !== undefined) props.push({ prop: "yaw", value: anyNumber("yaw", o.yaw) });
  if (o.pitch !== undefined) {
    props.push({ prop: "pitch", value: numberIn("pitch", o.pitch, -90, 90) });
  }
  if (o.over !== undefined) {
    props.push(
      { prop: "interpolationDelay", value: duration("animation delay", o.delay ?? 0) },
      { prop: "interpolationDuration", value: duration("animation duration", o.over) },
    );
  }
  if (o.teleportDuration !== undefined) {
    props.push({
      prop: "teleportDuration",
      value: duration("teleport duration", o.teleportDuration, MAX_TELEPORT_TICKS),
    });
  }
  if (o.scale !== undefined) props.push(vector("scale", o.scale));
  if (o.translation !== undefined) props.push(vector("translation", o.translation));
  if (o.rotation !== undefined) props.push(rotation("leftRotation", o.rotation));
  if (o.rightRotation !== undefined) props.push(rotation("rightRotation", o.rightRotation));
  if (o.brightness !== undefined) {
    props.push({
      prop: "brightness",
      value:
        o.brightness === "world"
          ? null
          : {
              block: numberIn("brightness", o.brightness.block, 0, 15, true),
              sky: numberIn("brightness", o.brightness.sky, 0, 15, true),
            },
    });
  }
  if (o.viewRange !== undefined) {
    props.push({ prop: "viewRange", value: numberIn("view range", o.viewRange, 0, Infinity) });
  }
  if (o.shadowRadius !== undefined) {
    props.push({
      prop: "shadowRadius",
      value: numberIn("shadow radius", o.shadowRadius, 0, Infinity),
    });
  }
  if (o.shadowStrength !== undefined) {
    props.push({
      prop: "shadowStrength",
      value: numberIn("shadow strength", o.shadowStrength, 0, Infinity),
    });
  }
  if (o.glowing !== undefined) props.push({ prop: "glowing", value: o.glowing });
  if (o.glowColor !== undefined) props.push(glowColor(o.glowColor));
  if (o.background !== undefined) props.push(background(o.background));
  if (o.opacity !== undefined) {
    props.push({ prop: "opacity", value: numberIn("opacity", o.opacity, 0, 255, true) });
  }
  if (o.textShadow !== undefined) props.push({ prop: "textShadow", value: o.textShadow });
  if (o.seeThrough !== undefined) props.push({ prop: "seeThrough", value: o.seeThrough });
  if (o.align !== undefined) {
    props.push({ prop: "align", value: oneOf("text alignment", o.align, ALIGNMENTS) });
  }
  if (o.lineWidth !== undefined) {
    props.push({
      prop: "lineWidth",
      value: numberIn("line width", o.lineWidth, 0, 2 ** 31 - 1, true),
    });
  }
  if (o.itemTransform !== undefined) {
    props.push({
      prop: "itemTransform",
      value: oneOf("item transform", o.itemTransform, ITEM_TRANSFORMS),
    });
  }
  if (o.tag !== undefined) props.push({ prop: "tag", value: tagArg("display", o.tag) });
  if (o.persistent !== undefined) props.push({ prop: "persistent", value: o.persistent });
  return props;
}

function spawnDisplay(
  display: "text" | "block" | "item",
  at: LocationExprInput | EntityExprInput,
  options: DisplayChanges,
): Stmt {
  return withLoc({ kind: "spawnDisplay", display, at, props: propsOf(options) });
}

/**
 * Construct a spawn statement for a text display: a text floating at a
 * location. "\n" starts a new line, and color codes work as in chat. The
 * new display is lastSpawnedEntity() afterwards.
 */
export function spawnTextDisplay(
  at: LocationExprInput | EntityExprInput,
  text: string | TextExprInput,
  options: TextDisplayOptions = {},
): Stmt {
  return spawnDisplay("text", at, { ...options, text });
}

/**
 * Construct a spawn statement for a block display: the model of a block,
 * without a block in the world. The block is a name with optional states,
 * like "stone" or "oak_stairs[facing=east,half=top]". Its corner is at the
 * location; see DisplayTransform.translation.
 */
export function spawnBlockDisplay(
  at: LocationExprInput | EntityExprInput,
  block: string,
  options: DisplayOptions = {},
): Stmt {
  return spawnDisplay("block", at, { ...options, block });
}

/** Construct a spawn statement for an item display: an item floating at a location, centered on it. */
export function spawnItemDisplay(
  at: LocationExprInput | EntityExprInput,
  item: ItemExprInput,
  options: ItemDisplayOptions = {},
): Stmt {
  return spawnDisplay("item", at, { ...options, item });
}

/** Construct a statement that changes the given properties of a display, or of several, and keeps the others. */
export function setDisplay(target: DisplayTarget, changes: DisplayChanges): Stmt {
  const props = propsOf(changes);
  if (props.length === 0) throw new RangeError("setDisplay needs at least one property to change");
  return withLoc({ kind: "setDisplay", target, props });
}

/**
 * Construct a statement that moves a display smoothly to a new state: the
 * client draws the way there during `over`. The script goes on at once. A
 * display must have been on the screen for a moment to be animated, so
 * wait two ticks after spawning it. The position of the display itself
 * moves with teleport() and `teleportDuration` instead.
 */
export function animateDisplay(target: DisplayTarget, animation: DisplayAnimation): Stmt {
  if (animation.over === undefined) throw new RangeError("animateDisplay needs a duration (over)");
  return withLoc({ kind: "setDisplay", target, props: propsOf(animation) });
}

/** Construct a statement that removes a display, or several. Anything else is left alone. */
export function removeDisplay(target: DisplayTarget): Stmt {
  return withLoc({ kind: "removeDisplay", target });
}

/**
 * Construct a statement that hides a display, or several, from everybody
 * (engine-only). It stays where it is and can be changed meanwhile.
 */
export function hideDisplay(target: DisplayTarget): Stmt {
  return displays.hideDisplay({ target });
}

/** Construct a statement that shows a hidden display, or several, again (engine-only). */
export function showDisplay(target: DisplayTarget): Stmt {
  return displays.showDisplay({ target });
}

/** Construct a statement that seats a display on an entity, so that it moves along with it. It sits on top; translation moves it from there. */
export function mountDisplay(target: DisplayTarget, vehicle: EntityExprInput): Stmt {
  return withLoc({ kind: "mountDisplay", target, vehicle });
}

/** Construct a statement that takes a display off the entity it sits on. It stays where it is. */
export function dismountDisplay(target: DisplayTarget): Stmt {
  return withLoc({ kind: "dismountDisplay", target });
}

/** Construct an expression for the display that carries a scoreboard tag, or no value. Only loaded chunks are searched; with several, any one. */
export function displayTagged(tag: string | TextExprInput): EntityExpr {
  return { kind: "displayTagged", tag: tagArg("display", tag) } as EntityExpr;
}

/** Construct an expression for all displays that carry a scoreboard tag, in the loaded chunks. */
export function displaysTagged(tag: string | TextExprInput): DisplayListExpr {
  return { kind: "displaysTagged", tag: tagArg("display", tag) };
}

/** Construct an expression for the text of a text display. No value for anything else. */
export function textOfDisplay(target: EntityExprInput): TextExpr {
  return { kind: "textOfDisplay", target } as TextExpr;
}

/** Construct a condition: the chunk at a location is loaded, so its displays can be found. */
export function chunkLoaded(location: LocationExprInput): Cond {
  return { kind: "chunkLoaded", location };
}
