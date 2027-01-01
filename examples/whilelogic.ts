import type { Cond, Script, Stmt } from "../src/index.js";
import {
  add,
  and,
  chance,
  command,
  defineFn,
  equals,
  fmt,
  isSet,
  lessThan,
  localVar,
  not,
  or,
  param,
  player,
  returnValue,
  script,
  send,
  set,
  startsWith,
  textLength,
  wait,
  whileLoop,
} from "../src/index.js";

// and / or / not in the head of a while loop, core language.
const n = localVar("n");
const name = localVar("name");
const nobody = localVar("nobody");

/** How many rounds a loop makes that counts n up from 0. */
const rounds = (label: string, cond: Cond): Stmt[] => [
  set(n, 0),
  whileLoop(cond, [add(n, 1)]),
  send(player(), fmt("rounds ", label, ": ", n)),
];

const asked = localVar("asked");
/** True or false as told, and a message that it was asked. */
const ask = defineFn(
  "wlAsk",
  [param("who", "player"), param("label", "text"), param("answer", "boolean")],
  "boolean",
  [send(localVar("who"), fmt("asked ", localVar("label"))), returnValue(localVar("answer"))],
);
const once = (cond: Cond): Stmt[] => [
  set(asked, 0),
  whileLoop(and(lessThan(asked, 1), cond), [add(asked, 1)]),
];

export const whileLogicScript: Script = script(
  ask,
  command("whilelogic", null, [
    ...rounds("and", and(lessThan(n, 10), not(equals(n, 4)))),
    ...rounds("or", or(equals(n, 0), equals(n, 1), equals(n, 2))),
    ...rounds("nested", and(or(lessThan(n, 3), equals(n, 3)), not(equals(n, 7)))),
    ...rounds("not and", not(and(not(lessThan(n, 5)), not(isSet(nobody))))),
    ...rounds("not or", not(or(equals(n, 6), isSet(nobody)))),
    ...rounds("unset", or(equals(nobody, 1), and(lessThan(n, 2), not(equals(nobody, 1))))),
    set(localVar("never"), 0),
    ...rounds("no chance", and(lessThan(n, 5), not(chance(localVar("never"))))),
    // Other kinds of conditions, and a wait in the body.
    set(name, "a"),
    whileLoop(and(startsWith(name, "a"), lessThan(textLength(name), 4)), [
      set(name, fmt(name, "b")),
      wait(1, "ticks"),
    ]),
    send(player(), fmt("rounds name: ", name)),
    send(player(), "whilelogic: done"),
  ]),
  // The second operand is only looked at when the first does not decide.
  command("whileasks", null, [
    ...once(
      or(equals(ask(player(), "or 1", true), true), equals(ask(player(), "or 2", true), true)),
    ),
    ...once(
      and(equals(ask(player(), "and 1", false), true), equals(ask(player(), "and 2", true), true)),
    ),
    ...once(
      and(
        equals(ask(player(), "both 1", true), true),
        equals(ask(player(), "both 2", false), true),
      ),
    ),
    send(player(), "whileasks: done"),
  ]),
);
