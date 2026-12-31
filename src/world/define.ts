import type { CanvasOptions, WorldCanvas } from "./canvas.js";

/** Runs on the finished canvas before a Ver. is made. Returned texts, or a throw, are failures. */
export type WorldCheck = (
  canvas: WorldCanvas,
) => void | readonly string[] | Promise<void | readonly string[]>;

export interface WorldOptions extends CanvasOptions {
  /** Name of the Minecraft world this describes. Default `"world"`. */
  world?: string;
  /** Draws the whole finished world, from nothing, every time. */
  draw: (canvas: WorldCanvas) => void | Promise<void>;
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
