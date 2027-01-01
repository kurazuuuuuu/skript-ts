import { describe, expect, it } from "vitest";
import {
  add,
  broadcast,
  cancelEvent,
  damageAmount,
  damageIsLethal,
  dividedBy,
  emit,
  emitIr,
  fmt,
  isEngineOnlyScript,
  not,
  num,
  onDamage,
  onDeath,
  script,
  send,
  setDamage,
  str,
  uncancelEvent,
  variable,
  victim,
  when,
} from "../../src/index.js";
import { deathScript } from "../../examples/death.js";
import { events3Script } from "../../examples/events3.js";
import { lethalScript } from "../../examples/lethal.js";
import { fixture } from "./fixture.js";

describe("whole sample programs (golden fixtures)", () => {
  it("death", () => {
    expect(emit(deathScript)).toBe(fixture("death.sk"));
  });
  it("events3", () => {
    expect(emit(events3Script)).toBe(fixture("events3.sk"));
  });
  it("lethal (engine-only IR)", () => {
    expect(isEngineOnlyScript(lethalScript)).toBe(true);
    expect(emitIr(lethalScript)).toBe(fixture("lethal.ir.json"));
  });
});

describe("gameplay events (phase 14)", () => {
  it("cancel, uncancel and set damage statements", () => {
    expect(
      emit(
        script(
          onDamage([cancelEvent(), uncancelEvent(), setDamage(dividedBy(damageAmount(), num(2)))]),
        ),
      ),
    ).toBe("on damage:\n    cancel event\n    uncancel event\n    set damage to (damage / 2)\n");
  });
});

describe("the damage that counts (engine-only)", () => {
  it("damageIsLethal has no .sk form", () => {
    const prog = script(
      onDamage((ctx) => [
        when(ctx.damageIsLethal(), cancelEvent()),
        when(not(damageIsLethal()), cancelEvent()),
      ]),
    );
    expect(isEngineOnlyScript(prog)).toBe(true);
    expect(() => emit(prog)).toThrow(/engine-only/);
    const kinds = JSON.stringify(JSON.parse(emitIr(prog)));
    expect(kinds).toContain('"finalDamage"');
    expect(kinds).toContain('"greaterOrEqual"');
  });
});

describe("event filters and more events (phase 16)", () => {
  const body = [broadcast(str("x"))];
  it("filtered damage headers: victim, attacker, or both", () => {
    expect(emit(script(onDamage(body, { victim: "player" })))).toBe(
      'on damage of player:\n    broadcast "x"\n',
    );
    expect(emit(script(onDamage(body, { attacker: "zombie" })))).toBe(
      'on damage by zombie:\n    broadcast "x"\n',
    );
    expect(
      emit(script(onDamage(body, { victim: "player", attacker: ["zombie", "skeleton"] }))),
    ).toBe('on damage of player by zombie or skeleton:\n    broadcast "x"\n');
  });
});

describe("event headers", () => {
  const body = [broadcast(str("x"))];
  it("death", () => {
    expect(emit(script(onDeath(body)))).toBe('on death:\n    broadcast "x"\n');
  });
});

describe("victim expression (death events have no player)", () => {
  it("emits victim in value and string positions", () => {
    expect(
      emit(
        script(
          onDeath([
            add(variable("deaths", victim()), num(1)),
            send(victim(), fmt("total: ", variable("deaths", victim()))),
          ]),
        ),
      ),
    ).toBe(
      'on death:\n    add 1 to {deaths::%victim%}\n    send "total: %{deaths::%victim%}%" to victim\n',
    );
  });
});
