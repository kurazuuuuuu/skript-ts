import { describe, expect, it } from "vitest";
import {
  attacker,
  broadcast,
  cancelEvent,
  damageAmount,
  damageCause,
  emit,
  eventBlock,
  eventItem,
  fmt,
  isEngineOnlyScript,
  locationOf,
  num,
  onBlockBreak,
  onDamage,
  plus,
  script,
  set,
  setDamage,
  typeOf,
  variable,
} from "../../src/index.js";
import { gameplayScript } from "../../examples/gameplay.js";
import { eventCtxScript } from "../../examples/eventctx.js";
import { fixture } from "./fixture.js";

describe("whole sample programs (golden fixtures)", () => {
  it("gameplay", () => {
    expect(emit(gameplayScript)).toBe(fixture("gameplay.sk"));
  });
  it("eventctx", () => {
    expect(emit(eventCtxScript)).toBe(fixture("eventctx.sk"));
  });
});

describe("gameplay events (phase 14)", () => {
  it("event values in value position", () => {
    expect(
      emit(
        script(
          onDamage([
            set(variable("a"), eventBlock()),
            set(variable("b"), eventItem()),
            set(variable("c"), attacker()),
            set(variable("d"), damageAmount()),
            set(variable("e"), damageCause()),
            set(variable("f"), typeOf(eventBlock())),
            set(variable("g"), locationOf(eventBlock())),
          ]),
        ),
      ),
    ).toBe(
      "on damage:\n" +
        "    set {a} to event-block\n" +
        "    set {b} to event-item\n" +
        "    set {c} to attacker\n" +
        "    set {d} to damage\n" +
        "    set {e} to damage cause\n" +
        "    set {f} to type of event-block\n" +
        "    set {g} to location of event-block\n",
    );
  });
  it("event values interpolated in a format string", () => {
    expect(
      emit(
        script(
          onBlockBreak([
            broadcast(
              fmt(eventBlock(), "/", eventItem(), "/", typeOf(eventItem()), "/", damageCause()),
            ),
          ]),
        ),
      ),
    ).toBe(
      'on block break:\n    broadcast "%event-block%/%event-item%/%type of event-item%/%damage cause%"\n',
    );
  });
  it("type-of parenthesizes an arithmetic operand", () => {
    expect(emit(script(onDamage([set(variable("t"), typeOf(plus(num(1), num(2))))])))).toBe(
      "on damage:\n    set {t} to type of ((1 + 2))\n",
    );
  });
  it("gameplay constructs are core language, not engine-only", () => {
    expect(isEngineOnlyScript(gameplayScript)).toBe(false);
    expect(
      isEngineOnlyScript(
        script(
          onDamage([cancelEvent(), setDamage(damageAmount())]),
          onBlockBreak([broadcast(fmt(typeOf(eventBlock()), " ", damageCause()))]),
        ),
      ),
    ).toBe(false);
  });
});
