import type {
  Cond,
  EventBody,
  NumArg,
  NumExpr,
  Stmt,
  TextExpr,
  TextExprInput,
  TopLevel,
} from "../../index.js";
// The engine still has these in its own namespace, so they are defined as its builtins.
// oxlint-disable-next-line no-restricted-imports
import { defineBuiltins } from "../../extension.js";

/** The context of the timer events. */
export interface TimerCtx {
  timerId(): TextExpr;
}

const timerCtx: TimerCtx = { timerId: () => timerId() };

// ---------------------------------------------------------------------------
// Engine builtins (SharpSK slice, phase 7): named countdown timers
//
// Timers are SharpSK's headline standalone feature, reimplemented on
// the Bukkit scheduler. A timer is created with a name and a duration
// in seconds; the tick event fires every second while it runs (after
// the remaining time is decremented, while it is still above zero),
// and the complete event fires once when the countdown reaches zero,
// after which the timer no longer exists. Stopping removes a timer
// silently; pausing freezes it (still active, no ticks). Creating a
// timer whose name is already in use restarts it.
// ---------------------------------------------------------------------------

function requireTimerId(id: string): string {
  if (typeof id !== "string" || id.trim() === "") {
    throw new RangeError("timer id must be a non-empty string");
  }
  return id;
}

// The timers are builtin extension constructs (namespace
// "skript-ts", see docs/extensions.md): the engine registers their
// handlers itself, and they have no .sk form.
const timers = defineBuiltins({
  statements: {
    timerCreate: { args: { id: "textLiteral", seconds: "number" } },
    timerStop: { args: { id: "textLiteral" } },
    timerPause: { args: { id: "textLiteral" } },
    timerResume: { args: { id: "textLiteral" } },
  },
  expressions: {
    timerId: { args: {}, returns: "text" },
    timerTimeLeft: { args: { name: "text" }, returns: "number" },
  },
  conditions: {
    timerActive: { args: { name: "text" } },
  },
  events: {
    timerTick: { args: {}, context: timerCtx },
    timerComplete: { args: {}, context: timerCtx },
  },
});

/** Construct a timer-create statement (engine builtin): start a named countdown of the given seconds. */
export function timerCreate(id: string, seconds: NumArg): Stmt {
  return timers.timerCreate({ id: requireTimerId(id), seconds });
}

/** Construct a timer-stop statement (engine builtin): remove a timer without firing its complete event. */
export function timerStop(id: string): Stmt {
  return timers.timerStop({ id: requireTimerId(id) });
}

/** Construct a timer-pause statement (engine builtin): freeze a timer's countdown. */
export function timerPause(id: string): Stmt {
  return timers.timerPause({ id: requireTimerId(id) });
}

/** Construct a timer-resume statement (engine builtin): continue a paused timer. */
export function timerResume(id: string): Stmt {
  return timers.timerResume({ id: requireTimerId(id) });
}

/** Construct an on-timer-tick event (engine builtin): fires every second while a timer runs. */
export function onTimerTick(body: readonly Stmt[]): TopLevel;

export function onTimerTick(body: (ctx: TimerCtx) => readonly Stmt[]): TopLevel;

export function onTimerTick(body: EventBody<TimerCtx>): TopLevel {
  return timers.onTimerTick(body);
}

/** Construct an on-timer-complete event (engine builtin): fires once when a timer's countdown reaches zero. */
export function onTimerComplete(body: readonly Stmt[]): TopLevel;

export function onTimerComplete(body: (ctx: TimerCtx) => readonly Stmt[]): TopLevel;

export function onTimerComplete(body: EventBody<TimerCtx>): TopLevel {
  return timers.onTimerComplete(body);
}

/** Construct a timer-id expression: the name of the timer, inside timer events. */
export function timerId(): TextExpr {
  return timers.timerId();
}

/** Construct a timer-time-left expression (engine builtin): seconds remaining on the named timer, or no value when it is not active. */
export function timerTimeLeft(name: TextExprInput): NumExpr {
  return timers.timerTimeLeft({ name });
}

/** Construct a timer-active condition (engine builtin): the named timer exists (running or paused). */
export function timerActive(name: TextExpr): Cond {
  return timers.timerActive({ name });
}
