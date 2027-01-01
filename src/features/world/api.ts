import type {
  BlockExpr,
  BlockExprInput,
  EntityExprInput,
  Expr,
  ItemExprInput,
  LocationExpr,
  PlaceExprInput,
  NumArg,
  NumExpr,
  Stmt,
  TextExpr,
  TextExprInput,
  WorldExpr,
  WorldExprInput,
} from "../../ast.js";
import { toExpr, toNumExpr, withLoc, type Value } from "../../builder.js";
import { num } from "../values/api.js";
import type { RelativeDirection, WeatherName } from "./ast.js";

export type { RelativeDirection, WeatherName } from "./ast.js";

/** Construct a location-of expression. */
export function locationOf(target: Expr): LocationExpr {
  return { kind: "locationOf", target } as LocationExpr;
}

/** Construct a teleport statement. */
export function teleport(target: EntityExprInput, location: PlaceExprInput): Stmt {
  return withLoc({ kind: "teleport", target, location });
}

// ---------------------------------------------------------------------------
// Core language (phase 18): world operations and periodical events
//
// Semantics mirror the real Skript 2.17.1, verified against the
// sandbox server with hand-written probe scripts (four rounds;
// see the development log):
//
// - Blocks and locations are values with agreed print forms: a
//   block prints as '<type>' at <cx>, <cy>, <cz> in world
//   '<name>' using its CENTER coordinates, a location as
//   "x: <x>, y: <y>, z: <z>, yaw: <yaw>, pitch: <pitch> in
//   '<world>'", and locationOf a block is its center location.
// - location() with three arguments builds in the server's main
//   world; the four-argument form takes a world expression.
//   Coordinates read back as the stored doubles
//   (`x-coordinate of ...`). A location shifts by a vector
//   (offsetLocation, the `~` operator); relativeBlock walks from
//   a block or location in an absolute direction (above / below
//   / the cardinals, with an optional block count) or in the
//   facing-relative front / behind, which follow the target
//   location's direction (a block's location faces south).
// - worldOf — an engine builtin since phase 6 — is core
//   language: `world of %player/location/block%` is plain
//   Skript, so the node is no longer engine-only. world(name)
//   is `world "<name>"` (no value for an unknown name).
// - worldTime is the world's clock as an "H:MM" text (0 ticks
//   reads 6:00, 6000 reads 12:00, 18000 reads 0:00);
//   setWorldTime takes a clockTime literal or an expression
//   carrying a clock text (a variable set from worldTime works).
//   The original's timespan set form parses but its effect
//   could not be verified, so it is deliberately not offered.
// - worldWeather reads "clear" / "rain" / "thunder";
//   setWorldWeather takes the name as a literal. Weather values
//   round-trip through variables in the original, but a plain
//   TEXT does not convert (a set from a text variable silently
//   does nothing) and a quoted text never compares equal —
//   hence the dedicated weatherType literal, emitted bare.
// - every() is the periodical trigger. The period is a number
//   literal (expressions are rejected by the original's parser),
//   fractional amounts work, and the units are ticks / seconds /
//   minutes. The first firing comes one full period after load;
//   a reload re-anchors the schedule. The body has no event
//   context.
// - Original-side quirk: this family's composite expressions
//   (and typeOf over a variable) do not parse inside string
//   interpolations in Skript 2.17.1 — assign to a variable and
//   interpolate the variable instead, as the world sample does.
// ---------------------------------------------------------------------------

/** Construct a block-at expression: the block at a location, or where an entity is (`block at %location%`). */
export function blockAt(location: PlaceExprInput): BlockExpr {
  return { kind: "blockAt", location } as BlockExpr;
}

/** Options for location(): which world, and which way it faces. */
export interface LocationOptions {
  /** The world to build in; without one it is the server's main world. */
  world?: WorldExprInput;
  /**
   * The facing yaw in degrees, as `yawOf` reads it (0 south, 90 west,
   * 180 north, 270 east). Stored as given, like Skript's location():
   * a teleport wraps it into range.
   */
  yaw?: NumArg;
  /** The facing pitch in degrees (-90 up, 0 level, 90 down), stored as given. */
  pitch?: NumArg;
}

/**
 * Construct a location expression: Skript's location() function.
 * With three arguments the location is in the server's main
 * world; pass a world expression as the fourth argument to build
 * it in a specific world, or an options object to also give the
 * facing it should carry (a teleport there turns the entity to it).
 */
export function location(x: NumArg, y: NumArg, z: NumArg, world?: WorldExprInput): LocationExpr;
export function location(x: NumArg, y: NumArg, z: NumArg, options: LocationOptions): LocationExpr;
export function location(
  x: NumArg,
  y: NumArg,
  z: NumArg,
  worldOrOptions?: WorldExprInput | LocationOptions,
): LocationExpr {
  const at = { kind: "locationAt" as const, x: toNumExpr(x), y: toNumExpr(y), z: toNumExpr(z) };
  if (worldOrOptions !== undefined && !("kind" in worldOrOptions)) {
    const options = worldOrOptions;
    return {
      ...at,
      ...(options.world !== undefined ? { world: options.world } : {}),
      ...(options.yaw !== undefined ? { yaw: toNumExpr(options.yaw) } : {}),
      ...(options.pitch !== undefined ? { pitch: toNumExpr(options.pitch) } : {}),
    } as LocationExpr;
  }
  return (worldOrOptions === undefined ? at : { ...at, world: worldOrOptions }) as LocationExpr;
}

/** Construct an x-coordinate expression: the x coordinate of a location, an entity or a block. */
export function xOf(target: PlaceExprInput): NumExpr {
  return { kind: "xOf", target } as NumExpr;
}

/** Construct a y-coordinate expression: the y coordinate of a location, an entity or a block. */
export function yOf(target: PlaceExprInput): NumExpr {
  return { kind: "yOf", target } as NumExpr;
}

/** Construct a z-coordinate expression: the z coordinate of a location, an entity or a block. */
export function zOf(target: PlaceExprInput): NumExpr {
  return { kind: "zOf", target } as NumExpr;
}

/** Construct a yaw expression: the compass direction an entity or a location looks in, in degrees from 0 up to 360. 0 is south, 90 west, 180 north and 270 east. */
export function yawOf(target: PlaceExprInput): NumExpr {
  return { kind: "yawOf", target } as NumExpr;
}

/** Construct a pitch expression: how far down an entity or a location looks, in degrees. -90 is straight up, 0 level and 90 straight down. */
export function pitchOf(target: PlaceExprInput): NumExpr {
  return { kind: "pitchOf", target } as NumExpr;
}

/** Construct an offset-location expression: a location shifted by the given vector components (`<loc> ~ vector(<dx>, <dy>, <dz>)`). */
export function offsetLocation(
  location: PlaceExprInput,
  dx: NumArg,
  dy: NumArg,
  dz: NumArg,
): LocationExpr {
  return {
    kind: "offsetLoc",
    location,
    dx: toNumExpr(dx),
    dy: toNumExpr(dy),
    dz: toNumExpr(dz),
  } as LocationExpr;
}

const RELATIVE_DIRECTIONS: ReadonlySet<string> = new Set([
  "above",
  "below",
  "north",
  "south",
  "east",
  "west",
  "front",
  "behind",
]);

/**
 * Construct a relative-block expression: the block `amount`
 * blocks (default 1) in `direction` from a block, a location or an entity.
 * front / behind follow the target location's facing direction;
 * the other directions are absolute.
 */
export function relativeBlock(
  target: PlaceExprInput,
  direction: RelativeDirection,
  amount = 1,
): BlockExpr {
  if (!RELATIVE_DIRECTIONS.has(direction)) {
    throw new RangeError(`invalid relative direction: ${String(direction)}`);
  }
  // The amount stays a builder-level plain number (validated here):
  // accepting a number *expression* would open an unverified path —
  // the engine reads a missing/non-number amount as 0, while the
  // .sk form with an unset variable has no value, so the two
  // runtimes could diverge. Expression amounts wait for a probe.
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) {
    throw new RangeError("relative block amount must be a positive number");
  }
  return { kind: "relativeBlock", target, direction, amount: num(amount) } as unknown as BlockExpr;
}

/** Construct a world expression by name (`world "<name>"`): the named world, or no value when it does not exist. */
export function world(name: string): WorldExpr {
  if (typeof name !== "string" || name.trim() === "") {
    throw new RangeError("world name must be a non-empty string");
  }
  return { kind: "world", name } as WorldExpr;
}

/** Construct a world-of expression: the world of a player / location / block expression (core language since phase 18; an engine builtin in phase 6). */
export function worldOf(target: PlaceExprInput): WorldExpr {
  return { kind: "worldOf", target } as WorldExpr;
}

/** Construct a world-time expression: the world's clock as an "H:MM" text (`time in %world%`; 0 ticks reads "6:00"). */
export function worldTime(world: WorldExprInput): TextExpr {
  return { kind: "worldTime", world } as TextExpr;
}

/**
 * Construct a clock-time literal ("13:00"): a time-of-day value
 * for setWorldTime and for comparisons against worldTime. The
 * text is validated and canonicalized (hour unpadded, minutes
 * two digits), matching how the original prints time values.
 */
export function clockTime(text: string): Expr {
  const m = /^(\d{1,2}):(\d{2})$/.exec(typeof text === "string" ? text.trim() : "");
  if (m === null) {
    throw new RangeError(`invalid clock time: ${String(text)} (expected "H:MM")`);
  }
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  if (hour > 23 || minute > 59) {
    throw new RangeError(`invalid clock time: ${String(text)} (hour 0-23, minute 0-59)`);
  }
  return { kind: "clockTime", text: `${hour}:${m[2]}` };
}

/** Construct a world-weather expression: the world's weather as a name text (`weather in %world%`). */
export function worldWeather(world: WorldExprInput): Expr {
  return { kind: "worldWeather", world };
}

const WEATHER_NAMES: ReadonlySet<string> = new Set(["clear", "rain", "thunder"]);

/** Construct a weather literal (clear / rain / thunder): the value worldWeather reads and weather comparisons use. Emitted bare, as the original's weather literals are. */
export function weatherType(name: WeatherName): Expr {
  if (!WEATHER_NAMES.has(name)) {
    throw new RangeError(`invalid weather name: ${String(name)}`);
  }
  return { kind: "weatherType", name };
}

/** Construct a set-block statement: write an item's material at a location (`set block at <loc> to <item>`); an air item clears the block. */
export function setBlockAt(location: PlaceExprInput, itemValue: ItemExprInput): Stmt {
  return withLoc({ kind: "setBlock", location, item: itemValue });
}

/** Construct a set-world-time statement: set a world's clock (`set time in <world> to <time>`). The value is a clockTime literal or an expression carrying a clock text. */
export function setWorldTime(world: WorldExprInput, value: TextExprInput): Stmt {
  return withLoc({ kind: "setWorldTime", world, value });
}

/**
 * Construct a game-rule read (ENGINE-ONLY): the value of a game rule in a
 * world — a boolean for the on/off rules, a number for the integer ones.
 * The name is the one the `/gamerule` command takes, such as
 * "advance_time" or "maxEntityCramming". Without a world it is the
 * server's main world. No value for an unknown rule or world. Skript
 * 2.17.1 on Paper 1.21.11 cannot read or write game rules (probed: no
 * read expression parses, and its write effect applies no real rule),
 * so a script using this has no `.sk` form.
 */
export function gameRuleOf(name: string, world?: WorldExprInput): Expr {
  return world === undefined ? { kind: "gameRuleOf", name } : { kind: "gameRuleOf", name, world };
}

/**
 * Construct a set-game-rule statement (ENGINE-ONLY, see gameRuleOf):
 * write a boolean or a number to a game rule by its command name, in a
 * world (the main world by default). A value of the wrong kind for the
 * rule leaves it unchanged; an unknown rule or world does nothing.
 */
export function setGameRule(name: string, value: Value, world?: WorldExprInput): Stmt {
  const stmt = { kind: "setGameRule" as const, name, value: toExpr(value) };
  return withLoc(world === undefined ? stmt : { ...stmt, world });
}

/** Construct a set-world-weather statement: set a world's weather by name (`set weather in <world> to rain`). */
export function setWorldWeather(world: WorldExprInput, name: WeatherName): Stmt {
  if (!WEATHER_NAMES.has(name)) {
    throw new RangeError(`invalid weather name: ${String(name)}`);
  }
  return withLoc({ kind: "setWorldWeather", world, name });
}
