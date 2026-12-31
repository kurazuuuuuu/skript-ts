import type { Emitters, OwnedLine } from "../../emit-core.js";
import { emitBlock, own } from "../../emit-core.js";
import type { CommandArgType, Nodes } from "./ast.js";

export const emitters: Emitters<Nodes> = {
  top: {
    command: (t, path) => {
      // Phase 20: any number of typed arguments ([<type>]
      // for optional ones) plus the permission / usage /
      // aliases section entries before the trigger. The
      // "offlinePlayer" type spells "offline player" in the
      // header; every other type is its own name.
      const skArgType = (ty: CommandArgType): string =>
        ty === "offlinePlayer" ? "offline player" : ty;
      const argPart =
        t.args.length === 0
          ? ""
          : " " +
            t.args
              .map((a) => (a.optional ? `[<${skArgType(a.type)}>]` : `<${skArgType(a.type)}>`))
              .join(" ");
      const lines: OwnedLine[] = [own(`command /${t.name}${argPart}:`, path, t.loc)];
      if (t.permission !== undefined) {
        lines.push(own(`    permission: ${t.permission}`, path, t.loc));
      }
      if (t.usage !== undefined) {
        lines.push(own(`    usage: ${t.usage}`, path, t.loc));
      }
      if (t.aliases !== undefined && t.aliases.length > 0) {
        lines.push(own(`    aliases: ${t.aliases.join(", ")}`, path, t.loc));
      }
      // Feedback C6: the cooldown trio and the executable-by
      // entry, after the phase-20 sections (section order is
      // free in the original; the cooldown-first order was
      // probed against the real Skript 2.17.1). The cooldown
      // amount is a plain number of seconds, fractional amounts
      // printing plainly like timespan literals. "both" spells
      // "players and console" in the original's grammar.
      if (t.cooldown !== undefined) {
        lines.push(own(`    cooldown: ${String(t.cooldown)} seconds`, path, t.loc));
      }
      if (t.cooldownMessage !== undefined) {
        lines.push(own(`    cooldown message: ${t.cooldownMessage}`, path, t.loc));
      }
      if (t.cooldownBypass !== undefined) {
        lines.push(own(`    cooldown bypass: ${t.cooldownBypass}`, path, t.loc));
      }
      if (t.executableBy !== undefined) {
        const who = t.executableBy === "both" ? "players and console" : t.executableBy;
        lines.push(own(`    executable by: ${who}`, path, t.loc));
      }
      lines.push(own("    trigger:", path, t.loc));
      lines.push(...emitBlock(t.body, 2, path, "body"));
      return lines;
    },
  },
};
