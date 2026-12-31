import { describe, expect, it } from "vitest";
import {
  add,
  broadcast,
  cancelEvent,
  damageAmount,
  dividedBy,
  emit,
  fmt,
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
} from "../../src/index.js";
import { deathScript } from "../../examples/death.js";
import { events3Script } from "../../examples/events3.js";
import { fixture } from "./fixture.js";

describe("whole sample programs (golden fixtures)", () => {
  it("death", () => {
    expect(emit(deathScript)).toBe(fixture("death.sk"));
  });
  it("events3", () => {
    expect(emit(events3Script)).toBe(fixture("events3.sk"));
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
