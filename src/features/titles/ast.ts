import type { Expr, SourceLoc } from "../../ast.js";
import type { TimespanUnit } from "../time/ast.js";

/**
 * A title timing in literal form (phase 21): a literal timespan for
 * one part of a title send (fade-in, stay, fade-out). Fractional
 * amounts are fine (2.5 seconds is 50 ticks on the wire, probed).
 * Since phase 23 the builders also accept any timespan-valued
 * expression in these slots, like the original (a timespan variable
 * parses there — probed); a TitleTiming is normalized to a timespan
 * literal expression by the builders.
 */
export interface TitleTiming {
  amount: number;
  unit: TimespanUnit;
}

export type TitlesStmt =
  // Core-language display effects and boss bar changes
  // (phase 21), mirroring the forms probed against the real
  // Skript 2.17.1 (raw client packets; see the development
  // log):
  // - sendTitle sends a title and/or subtitle to a player
  //   (`send title %object% [with subtitle %object%] to
  //   %player%`, or `send subtitle %object% to %player%` for
  //   the subtitle-only form). Exactly one of title / subtitle
  //   may be absent (the builder enforces that at least one is
  //   present). The optional timing tail — `for <stay>`,
  //   `with fadein <t>`, `and fade out <t>` — comes AFTER the
  //   target (putting `for` before `to` is a parse error in
  //   the original). Wire behavior (probed): when at least one
  //   timing is given, one times packet precedes the text
  //   packets and every unspecified part is filled with the
  //   defaults fade-in 10 / stay 70 / fade-out 20 ticks; when
  //   no timing is given, no times packet is sent at all (the
  //   client keeps its previous timings). A title-only send
  //   sends no subtitle packet and vice versa. The text slots
  //   are %object% — any expression, stringified like a chat
  //   message.
  // - sendActionBar shows a message in the action bar
  //   (`send action bar %object% to %player%`); no timings
  //   exist for it in the original.
  // - clearTitle clears the shown title (`clear title of
  //   %player%`); with reset set it additionally resets the
  //   title timings (`reset title of %player%`) — one packet,
  //   carrying the reset flag.
  // - The boss bar changes write the bar's properties and
  //   viewer set: `set title of %bossbar% to %text%`, `set
  //   color of %bossbar% to <color>` (a literal name), `set
  //   progress of %bossbar% to <fraction>` (a fraction 0..1,
  //   clamped by the original — writing 50 reads back 1;
  //   percent literals in hand-written Skript are the same
  //   fraction divided by 100), `add %player% to viewers of
  //   %bossbar%` and `remove %player% from viewers of
  //   %bossbar%`. (Style (notches) and the sky/fog/music
  //   flags were deferred in this phase and are covered in
  //   phase 24 — see setBossBarStyle / setBossBarFlag below.)
  | {
      kind: "sendTitle";
      target: Expr;
      title?: Expr;
      subtitle?: Expr;
      fadeIn?: Expr;
      stay?: Expr;
      fadeOut?: Expr;
      loc?: SourceLoc;
    }
  | { kind: "sendActionBar"; target: Expr; message: Expr; loc?: SourceLoc }
  | { kind: "clearTitle"; target: Expr; reset: boolean; loc?: SourceLoc };

/** What this feature adds to the AST (registered in ../nodes.ts). */
export interface Nodes {
  event: never;
  expr: never;
  cond: never;
  stmt: TitlesStmt;
  top: never;
}
