import type { SourceLoc, Stmt } from "../../ast.js";

/**
 * Represents a Skript command argument type. The set mirrors the
 * classes Skript 2.17.1 accepts in command headers, which it maps
 * onto Brigadier argument types (all probed against the real
 * Skript in phase 20):
 * - "text": one word, or the rest of the line in last position.
 * - "player": an ONLINE player by name (case-insensitive); an
 *   offline name is a parse failure, and selectors (@p etc.) are
 *   rejected outright.
 * - "offlinePlayer": emitted as "offline player"; ANY name
 *   resolves (the value is the offline player of that name).
 * - "integer": a Brigadier long (fractional input is invalid).
 * - "number": a Brigadier double.
 * - "boolean": only the literals "true" / "false".
 * - "item": a single-token item id ("diamond_sword",
 *   "minecraft:diamond_sword").
 */
export type CommandArgType =
  | "text"
  | "player"
  | "offlinePlayer"
  | "integer"
  | "number"
  | "boolean"
  | "item";

/**
 * One declared command argument (phase 20). There is deliberately
 * no default value: the original's `[<type> = <expr>]` form loads
 * under 2.17.1 but is broken there — omission yields no value (the
 * default never applies) and supplying a value fails dispatch
 * ("Unknown or incomplete command") — so the subset does not
 * offer it.
 */
export interface CommandArgSpec {
  type: CommandArgType;
  /** Optional arguments emit as [<type>] and may be omitted; an omitted argument has no value. */
  optional: boolean;
}

/** Who may execute a command (the `executable by` section): players only, the console only, or both. */
export type CommandExecutableBy = "players" | "console" | "both";

export type CommandsTopLevel =
  // A command (generalized in phase 20): a list of typed arguments
  // plus the section entries the original supports — permission,
  // usage, aliases. The legacy single-argument builder maps onto
  // a one-element args list. `permissionMessage` is deliberately
  // absent: 2.17.1 deprecates the entry (a load-time deprecation)
  // and never delivers the message — a sender without permission
  // cannot address the command at all and gets the same
  // "Unknown or incomplete command" failure as an unknown command.
  // Feedback C6 adds the cooldown trio and `executableBy`:
  // `cooldown` is a plain number of seconds (fractional allowed),
  // emitted as a timespan (`cooldown: 2.5 seconds`);
  // `cooldownMessage` / `cooldownBypass` map to the original's
  // `cooldown message:` / `cooldown bypass:` entries, and
  // `executableBy` to `executable by:` ("both" spells
  // "players and console" there).
  | {
      kind: "command";
      name: string;
      args: readonly CommandArgSpec[];
      permission?: string;
      usage?: string;
      aliases?: readonly string[];
      cooldown?: number;
      cooldownMessage?: string;
      cooldownBypass?: string;
      executableBy?: CommandExecutableBy;
      body: readonly Stmt[];
      loc?: SourceLoc;
    };

/** What this feature adds to the AST (registered in ../nodes.ts). */
export interface Nodes {
  event: never;
  expr: never;
  cond: never;
  stmt: never;
  top: CommandsTopLevel;
}
