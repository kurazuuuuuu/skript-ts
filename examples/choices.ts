import {
  choiceKey,
  command,
  equals,
  fmt,
  ifElse,
  localVar,
  onChoice,
  player,
  script,
  send,
  sendChoices,
  str,
  when,
} from "../src/index.js";
import type { Script } from "../src/index.js";

// Choices in the chat: a short conversation, one click at a time.
// Engine-only, so the build emits only choices.ir.json.

const ask = command("chask", null, [
  send(player(), "&e[Elder]&r You look strong. Will you help us?"),
  sendChoices(player(), "elder", {
    accept: "&a[I will]",
    why: "&7[Why me?]",
    decline: "&c[Not today]",
  }),
]);

const answer = onChoice("elder", (ctx) => [
  send(ctx.player(), fmt("elder: ", ctx.choiceKey())),
  // The next question may use the same id: the old choices are over by now.
  when(
    equals(ctx.choiceKey(), str("why")),
    sendChoices(ctx.player(), "elder", { accept: "&a[Fine]", decline: "&c[No]" }),
  ),
]);

/** Choices that end after a second, and one whose label has no value. */
const quick = command("chquick", null, [
  sendChoices(
    player(),
    "quick",
    { grab: "&b[Grab it]", hidden: localVar("unset"), leave: fmt("[Leave, ", player(), "]") },
    { seconds: 1 },
  ),
]);

const quickAnswer = onChoice("quick", [
  ifElse(
    equals(choiceKey(), str("grab")),
    [send(player(), "quick: grabbed")],
    [send(player(), "quick: left")],
  ),
]);

export const choicesScript: Script = script(ask, answer, quick, quickAnswer);
