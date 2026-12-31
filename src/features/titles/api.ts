import type { Expr, PlayerExprInput, Stmt } from "../../ast.js";
import { isExprValue, withLoc } from "../../builder.js";
import type { TitleTiming } from "./ast.js";

export type { TitleTiming } from "./ast.js";

// ---------------------------------------------------------------------------
// Core language (phase 21): display effects and boss bars
//
// Semantics mirror the real Skript 2.17.1, verified against the
// sandbox server with hand-written probe scripts whose client
// packets were captured raw (see the development log):
//
// - Titles: `send title %object% [with subtitle %object%] to
//   %player%` plus a timing tail AFTER the target — `for
//   <timespan>` (the stay), `with fadein <timespan>`, `and fade
//   out <timespan>`, in any combination. When at least one
//   timing is given the client receives one times packet with
//   the unspecified parts filled by the defaults (fade-in 10,
//   stay 70, fade-out 20 ticks); with no timing at all no times
//   packet is sent and the client keeps its previous timings.
//   A subtitle-only send (`send subtitle ...`) shows the
//   subtitle under whatever title is up (or the next one). The
//   text slots accept any expression, stringified like a chat
//   message. `clear title of %player%` hides the title;
//   `reset title of %player%` also resets the timings.
// - Action bar: `send action bar %object% to %player%` — one
//   packet, no timing concept.
// - Boss bars (core since Skript 2.16): the create expression
//   makes a bar value (fresh: empty title, progress 1, white,
//   solid). The plain create forms are `a boss bar`,
//   `a <color> boss bar`, `a bossbar with title %text%` and
//   `a <color> bossbar with title %text%`. Properties are
//   written with the change forms (title / color / progress —
//   progress is a fraction 0..1 that the original clamps) and
//   the viewer set with add/remove; title and progress read
//   back as expressions. Phase 24 added the keyed forms
//   (`a keyed boss bar with key %text%` plus its color and
//   title variants, the `boss bar with key %text%` fetch and
//   `delete boss bar with key %text%`), bar styles, the
//   darken-sky / fog / boss-music flags, and the section
//   creation form (`set <var> to a boss bar:` with an
//   `event-bossbar` body).
// ---------------------------------------------------------------------------

/** The optional timing parts of a title send (phase 21, extended in phase 23): a literal timing or any timespan-valued expression for the fade-in, the stay (`for ...`) and the fade-out. Literal timings are normalized into timespan literal expressions; unspecified parts are filled with the original's defaults (10 / 70 / 20 ticks) whenever any timing is given. */
export interface TitleTimingOptions {
  fadeIn?: TitleTiming | Expr;
  stay?: TitleTiming | Expr;
  fadeOut?: TitleTiming | Expr;
}

/** The options of a title send: an optional subtitle plus the optional timing parts. */
export interface SendTitleOptions extends TitleTimingOptions {
  subtitle?: Expr;
}

function requireTitleTiming(label: string, timing: TitleTiming | undefined): void {
  if (timing === undefined) return;
  const validUnit = (
    [
      "ticks",
      "seconds",
      "minutes",
      "hours",
      "days",
      "weeks",
      "months",
      "years",
    ] as readonly string[]
  ).includes(timing.unit);
  if (
    typeof timing.amount !== "number" ||
    !Number.isFinite(timing.amount) ||
    timing.amount < 0 ||
    !validUnit
  ) {
    throw new RangeError(`invalid title ${label} timing: ${JSON.stringify(timing)}`);
  }
}

function normalizeTitleTiming(
  label: string,
  timing: TitleTiming | Expr | undefined,
): Expr | undefined {
  if (timing === undefined) return undefined;
  if (isExprValue(timing)) return timing;
  requireTitleTiming(label, timing);
  return { kind: "timespan", amount: timing.amount, unit: timing.unit };
}

function titleTimingFields(options: TitleTimingOptions): {
  fadeIn?: Expr;
  stay?: Expr;
  fadeOut?: Expr;
} {
  const fadeIn = normalizeTitleTiming("fade-in", options.fadeIn);
  const stay = normalizeTitleTiming("stay", options.stay);
  const fadeOut = normalizeTitleTiming("fade-out", options.fadeOut);
  return {
    ...(fadeIn !== undefined ? { fadeIn } : {}),
    ...(stay !== undefined ? { stay } : {}),
    ...(fadeOut !== undefined ? { fadeOut } : {}),
  };
}

/**
 * Construct a send-title statement (`send title <title> [with
 * subtitle <subtitle>] to <target> [for <stay>] [with fadein
 * <fadeIn>] [and fade out <fadeOut>]`): show a title (and an
 * optional subtitle) to a player. With no timing options the
 * client keeps its previous title timings; with any timing
 * given, the rest are filled with the defaults (fade-in 10,
 * stay 70, fade-out 20 ticks) — all probed on the wire.
 */
export function sendTitle(
  target: PlayerExprInput,
  title: Expr,
  options: SendTitleOptions = {},
): Stmt {
  return withLoc({
    kind: "sendTitle",
    target,
    title,
    ...(options.subtitle !== undefined ? { subtitle: options.subtitle } : {}),
    ...titleTimingFields(options),
  });
}

/**
 * Construct a subtitle-only send (`send subtitle <subtitle> to
 * <target> [...]`): set the subtitle under the currently shown
 * title (or the next one), with the same optional timing tail
 * as sendTitle. No title packet is sent.
 */
export function sendSubtitle(
  target: PlayerExprInput,
  subtitle: Expr,
  options: TitleTimingOptions = {},
): Stmt {
  return withLoc({
    kind: "sendTitle",
    target,
    subtitle,
    ...titleTimingFields(options),
  });
}

/** Construct a send-action-bar statement (`send action bar <message> to <target>`): show a message in the player's action bar. The message is any expression, stringified like a chat message. */
export function sendActionBar(target: PlayerExprInput, message: Expr): Stmt {
  return withLoc({ kind: "sendActionBar", target, message });
}

/** Construct a clear-title statement (`clear title of <target>`): hide the title currently shown to the player. The title timings are kept. */
export function clearTitle(target: PlayerExprInput): Stmt {
  return withLoc({ kind: "clearTitle", target, reset: false });
}

/** Construct a reset-title statement (`reset title of <target>`): hide the title currently shown to the player AND reset its timings to the client's defaults. */
export function resetTitle(target: PlayerExprInput): Stmt {
  return withLoc({ kind: "clearTitle", target, reset: true });
}
