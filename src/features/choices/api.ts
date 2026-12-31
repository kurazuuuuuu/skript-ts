import type {
  NumArg,
  PlayerExpr,
  PlayerExprInput,
  Stmt,
  TextExpr,
  TextExprInput,
  TopLevel,
} from "../../ast.js";
import type { EventBody } from "../../builder.js";
import { bodyOf, toExpr, toNumExpr, withLoc } from "../../builder.js";
import { defineBuiltins } from "../../extension.js";
import { player } from "../values/api.js";

// ---------------------------------------------------------------------------
// Choices in the chat (ENGINE-ONLY): a line of clickable labels, for a
// conversation or a yes / no question. The engine remembers what it offered
// to whom, and takes one answer per offer; docs/reference/choices.md says
// which clicks count.
// ---------------------------------------------------------------------------

/** The context of an onChoice handler. */
export interface ChoiceCtx {
  player(): PlayerExpr;
  choiceKey(): TextExpr;
}

const choiceCtx: ChoiceCtx = { player: () => player(), choiceKey: () => choiceKey() };

export interface SendChoicesOptions {
  /** How long the choices can be clicked, in seconds (default 60). */
  seconds?: NumArg;
}

const DEFAULT_SECONDS = 60;

/** Keys are compared with equals(), which ignores case, so only one case is allowed. */
const NAME = /^[a-z][a-z0-9_]*$/;

function requireName(what: string, name: string): string {
  if (typeof name !== "string" || !NAME.test(name)) {
    throw new RangeError(
      `${what} must be lower-case letters, digits and "_", starting with a letter, got ${JSON.stringify(name)}`,
    );
  }
  return name;
}

const choices = defineBuiltins({
  expressions: {
    choiceKey: { args: {}, returns: "text" },
  },
  events: {
    choice: { args: { id: "textLiteral" } },
  },
});

/**
 * Construct a send-choices statement (engine-only): show a player one chat
 * line of clickable labels, in the order given. A click runs the onChoice
 * handlers of the same id once, with choiceKey() as the key of the label.
 * Choices sent earlier to the player under the same id stop working. A label
 * without a value is left out. A target that is no player is a no-op.
 */
export function sendChoices(
  target: PlayerExprInput,
  id: string,
  labels: Readonly<Record<string, string | TextExprInput>>,
  options: SendChoicesOptions = {},
): Stmt {
  const entries = Object.entries(labels);
  if (entries.length === 0) throw new RangeError("sendChoices needs at least one choice");
  const seconds = options.seconds ?? DEFAULT_SECONDS;
  if (typeof seconds === "number" && !(seconds > 0 && seconds < Infinity)) {
    throw new RangeError(`sendChoices seconds must be a finite number above 0, got ${seconds}`);
  }
  return withLoc({
    kind: "sendChoices",
    target,
    id: requireName("choices id", id),
    choices: entries.map(([key, label]) => ({
      key: requireName("choice key", key),
      label: toExpr(label),
    })),
    seconds: toNumExpr(seconds),
  });
}

/** Construct an on-choice event (engine-only): a player clicked one of the choices sendChoices() sent them under this id. player() is that player and choiceKey() the key. */
export function onChoice(id: string, body: readonly Stmt[]): TopLevel;

export function onChoice(id: string, body: (ctx: ChoiceCtx) => readonly Stmt[]): TopLevel;

export function onChoice(id: string, body: EventBody<ChoiceCtx>): TopLevel {
  return choices.onChoice({ id: requireName("choices id", id) }, bodyOf(body, choiceCtx));
}

/** Construct a choice-key expression (engine-only): the key of the clicked choice, inside onChoice. */
export function choiceKey(): TextExpr {
  return choices.choiceKey();
}
