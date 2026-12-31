import type { Stmt, TopLevel } from "../../ast.js";
import { withLoc } from "../../builder.js";
import type { CommandArgSpec, CommandArgType, CommandExecutableBy } from "./ast.js";

export type { CommandArgType, CommandArgSpec, CommandExecutableBy } from "./ast.js";

/** The section entries a command declaration can carry (phase 20). */
export interface CommandOptions {
  /**
   * The permission a sender must hold to run the command. Senders
   * without it cannot address the command at all: under the real
   * Skript (2.17.1, Brigadier) the attempt fails exactly like an
   * unknown command, and the engine mirrors that. (The original's
   * separate "permission message" entry is deprecated there and
   * the message is never delivered, so the subset has no such
   * option.)
   */
  permission?: string;
  /** Text sent verbatim to the sender when required arguments are missing. */
  usage?: string;
  /** Alternative names for the command, with or without a leading slash. */
  aliases?: readonly string[];
  /**
   * Per-player cooldown in seconds (feedback C6): after a player
   * runs the command, running it again before this many seconds
   * have passed does not run the body. Must be a positive finite
   * number; fractions are allowed (`2.5` emits `2.5 seconds`).
   * Console senders are never cooled down.
   */
  cooldown?: number;
  /**
   * Text sent to a player who runs the command while it is on
   * cooldown for them (a single line). Under the engine the text
   * is sent with the usual color-code parsing but otherwise
   * as-is: the `%remaining time%` / `%elapsed time%`
   * substitutions the original performs are NOT applied in this
   * version, so those placeholders stay literal under the engine
   * (they are substituted under Skript). With no message, a
   * blocked run is silent under the engine.
   */
  cooldownMessage?: string;
  /**
   * A permission node whose holders skip the cooldown entirely
   * (the original's `cooldown bypass:` entry).
   */
  cooldownBypass?: string;
  /**
   * Who may execute the command (the original's
   * `executable by:` entry): `"players"` rejects non-player
   * senders, `"console"` rejects player senders, and `"both"`
   * (emitted as `players and console`) allows everyone. Under
   * the engine a rejected sender gets the same
   * unknown-command failure as a sender who fails the
   * permission check.
   */
  executableBy?: CommandExecutableBy;
}

const COMMAND_ARG_TYPES: ReadonlySet<string> = new Set([
  "text",
  "player",
  "offlinePlayer",
  "integer",
  "number",
  "boolean",
  "item",
]);

/** Construct one typed argument for the multi-argument form of command(). */
export function cmdArg(type: CommandArgType, optional = false): CommandArgSpec {
  if (!COMMAND_ARG_TYPES.has(type)) {
    throw new RangeError(`unknown command argument type: ${String(type)}`);
  }
  return { type, optional };
}

function isSpecList(
  args: CommandArgType | null | readonly CommandArgSpec[],
): args is readonly CommandArgSpec[] {
  return Array.isArray(args);
}

function requireCommandName(name: string): void {
  if (!/^[A-Za-z0-9_-]+$/.test(name)) {
    throw new RangeError(`invalid command name: ${JSON.stringify(name)}`);
  }
}

/**
 * Construct a command declaration. Two forms:
 *
 * - Legacy: `command(name, argType | null, body, argOptional?)` —
 *   at most one argument; the argument is optional unless the
 *   fourth parameter says otherwise.
 * - General (phase 20): `command(name, cmdArg(...)[], body,
 *   options?)` — any number of typed arguments, plus the
 *   permission / usage / aliases section entries via
 *   CommandOptions (the legacy form accepts an options object as
 *   its fourth argument too). Feedback C6 adds the cooldown /
 *   executable-by entries to the same options object.
 */
export function command(
  name: string,
  args: CommandArgType | null | readonly CommandArgSpec[],
  body: readonly Stmt[],
  extra?: boolean | CommandOptions,
): TopLevel {
  requireCommandName(name);
  let specs: readonly CommandArgSpec[];
  let options: CommandOptions | undefined;
  if (isSpecList(args)) {
    if (typeof extra === "boolean") {
      throw new RangeError(
        "the multi-argument form of command() takes CommandOptions as its fourth argument, not the legacy boolean",
      );
    }
    options = extra;
    specs = args.map((a) => cmdArg(a.type, a.optional === true));
  } else {
    options = typeof extra === "object" ? extra : undefined;
    const optional = typeof extra === "boolean" ? extra : args !== null;
    specs = args === null ? [] : [{ type: args, optional }];
  }
  if (options?.permission !== undefined && !/^\S+$/.test(options.permission)) {
    throw new RangeError(`invalid command permission: ${JSON.stringify(options.permission)}`);
  }
  if (options?.usage !== undefined && (options.usage === "" || /[\r\n]/.test(options.usage))) {
    throw new RangeError("command usage must be a single non-empty line");
  }
  const aliases = options?.aliases?.map((a) => {
    const bare = a.startsWith("/") ? a.slice(1) : a;
    if (!/^[A-Za-z0-9_-]+$/.test(bare)) {
      throw new RangeError(`invalid command alias: ${JSON.stringify(a)}`);
    }
    return a;
  });
  if (
    options?.cooldown !== undefined &&
    (typeof options.cooldown !== "number" ||
      !Number.isFinite(options.cooldown) ||
      options.cooldown <= 0)
  ) {
    throw new RangeError(`invalid command cooldown: ${JSON.stringify(options.cooldown)}`);
  }
  if (
    options?.cooldownMessage !== undefined &&
    (options.cooldownMessage === "" || /[\r\n]/.test(options.cooldownMessage))
  ) {
    throw new RangeError("command cooldown message must be a single non-empty line");
  }
  if (options?.cooldownBypass !== undefined && !/^\S+$/.test(options.cooldownBypass)) {
    throw new RangeError(
      `invalid command cooldown bypass: ${JSON.stringify(options.cooldownBypass)}`,
    );
  }
  if (
    options?.executableBy !== undefined &&
    options.executableBy !== "players" &&
    options.executableBy !== "console" &&
    options.executableBy !== "both"
  ) {
    throw new RangeError(`invalid command executableBy: ${JSON.stringify(options.executableBy)}`);
  }
  return withLoc({
    kind: "command",
    name,
    args: specs,
    ...(options?.permission !== undefined ? { permission: options.permission } : {}),
    ...(options?.usage !== undefined ? { usage: options.usage } : {}),
    ...(aliases !== undefined && aliases.length > 0 ? { aliases } : {}),
    ...(options?.cooldown !== undefined ? { cooldown: options.cooldown } : {}),
    ...(options?.cooldownMessage !== undefined ? { cooldownMessage: options.cooldownMessage } : {}),
    ...(options?.cooldownBypass !== undefined ? { cooldownBypass: options.cooldownBypass } : {}),
    ...(options?.executableBy !== undefined ? { executableBy: options.executableBy } : {}),
    body,
  });
}
