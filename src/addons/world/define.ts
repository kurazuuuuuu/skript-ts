import type { CanvasOptions, WorldCanvas } from "./canvas.js";

/** Runs on the finished canvas before a Ver. is made. Returned texts, or a throw, are failures. */
export type WorldCheck = (
  canvas: WorldCanvas,
) => void | readonly string[] | Promise<void | readonly string[]>;

export interface ConnectOptions {
  /** The first Ver. that is made this way; older ones come out as before when made again. Default 1. */
  from?: number;
  /**
   * Whether blocks outside the drawing may change to join it. They are
   * seen only by `world make --server-dir`. Default true.
   */
  outside?: boolean;
}

export interface WorldOptions extends CanvasOptions {
  /** Name of the Minecraft world this describes. Default `"world"`. */
  world?: string;
  /** Draws the whole finished world, from nothing, every time. */
  draw: (canvas: WorldCanvas) => void | Promise<void>;
  /**
   * Work out the states that come from the blocks around and were not
   * written: the sides of fences, walls, panes and bars, the post of a
   * wall, the corners of stairs, gates between walls. Default false.
   */
  connect?: boolean | ConnectOptions;
  /** Checks to pass before `world make` writes a Ver. */
  checks?: readonly WorldCheck[];
}

/** A world described in TypeScript, applied with `skript-ts world` (engine-only). */
export interface WorldDefinition extends WorldOptions {
  readonly kind: "world";
  readonly world: string;
}

/**
 * Describe a world as code. The description is the finished state;
 * `skript-ts world make` turns the difference from the last Ver. into
 * the next one, and `skript-ts world up` applies it. ENGINE-ONLY.
 */
export function defineWorld(options: WorldOptions): WorldDefinition {
  const world = options.world ?? "world";
  if (!/^[A-Za-z0-9._-]+$/.test(world) || /^\.+$/.test(world)) {
    throw new RangeError(`invalid world name "${world}"`);
  }
  const { connect } = options;
  const from = typeof connect === "object" ? connect.from : undefined;
  if (from !== undefined && !(Number.isInteger(from) && from >= 1)) {
    throw new RangeError(`invalid connect.from ${from}: give the number of a Ver.`);
  }
  return { ...options, kind: "world", world };
}

export function isWorldDefinition(value: unknown): value is WorldDefinition {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { kind?: unknown }).kind === "world" &&
    typeof (value as { draw?: unknown }).draw === "function"
  );
}
