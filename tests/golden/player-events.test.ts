import { describe, expect, it } from "vitest";
import {
  broadcast,
  cancelEvent,
  clickedEntity,
  emit,
  fmt,
  isEngineOnlyScript,
  toIr,
  onBedEnter,
  onBedLeave,
  onChat,
  onConsume,
  onCraft,
  onDamage,
  onDrop,
  onFirstJoin,
  onInventoryDrag,
  onJoin,
  onPickup,
  onProjectileHit,
  onQuit,
  onRespawn,
  onSwapHand,
  onToggleSneak,
  script,
  str,
} from "../../src/index.js";
import { chatLogScript } from "../../examples/chatlog.js";
import { events2Script } from "../../examples/events2.js";
import { events4Script } from "../../examples/events4.js";
import { fixture } from "./fixture.js";

describe("whole sample programs (golden fixtures)", () => {
  it("chatlog", () => {
    expect(emit(chatLogScript)).toBe(fixture("chatlog.sk"));
  });
  it("events2", () => {
    expect(emit(events2Script)).toBe(fixture("events2.sk"));
  });
  it("events4", () => {
    expect(emit(events4Script)).toBe(fixture("events4.sk"));
  });
});

describe("event filters and more events (phase 16)", () => {
  const body = [broadcast(str("x"))];
  it("pickup, drop, respawn and bed headers", () => {
    expect(emit(script(onPickup(body)))).toBe('on pick up:\n    broadcast "x"\n');
    expect(emit(script(onPickup(body, { item: "wheat" })))).toBe(
      'on pick up of wheat:\n    broadcast "x"\n',
    );
    expect(emit(script(onDrop(body)))).toBe('on drop:\n    broadcast "x"\n');
    expect(emit(script(onDrop(body, { item: ["egg", "compass"] })))).toBe(
      'on drop of egg or compass:\n    broadcast "x"\n',
    );
    expect(emit(script(onRespawn(body)))).toBe('on respawn:\n    broadcast "x"\n');
    expect(emit(script(onBedEnter(body)))).toBe('on bed enter:\n    broadcast "x"\n');
    expect(emit(script(onBedLeave(body)))).toBe('on bed leave:\n    broadcast "x"\n');
  });
  it("the new constructs are core language, not engine-only", () => {
    expect(isEngineOnlyScript(events2Script)).toBe(false);
    expect(
      isEngineOnlyScript(
        script(
          onDamage([broadcast(fmt(clickedEntity()))], {
            victim: "player",
            attacker: "zombie",
          }),
          onPickup([cancelEvent()], { item: "wheat" }),
          onBedEnter([broadcast(str("z"))]),
        ),
      ),
    ).toBe(false);
  });
});

describe("more events (feedback D)", () => {
  const body = [broadcast(str("x"))];
  it("the five core headers", () => {
    expect(emit(script(onConsume(body)))).toBe('on consume:\n    broadcast "x"\n');
    expect(emit(script(onCraft(body)))).toBe('on craft:\n    broadcast "x"\n');
    expect(emit(script(onProjectileHit(body)))).toBe('on projectile hit:\n    broadcast "x"\n');
    expect(emit(script(onToggleSneak(body)))).toBe('on toggle sneak:\n    broadcast "x"\n');
    // The drag builder predates the batch; it now takes the
    // standard options object like every other event builder.
    expect(emit(script(onInventoryDrag(body)))).toBe('on inventory drag:\n    broadcast "x"\n');
    expect(emit(script(onInventoryDrag(body, { priority: "low" })))).toBe(
      'on inventory drag with priority low:\n    broadcast "x"\n',
    );
  });
  it("the new builders take priorities and validate them", () => {
    expect(emit(script(onConsume(body, { priority: "highest" })))).toBe(
      'on consume with priority highest:\n    broadcast "x"\n',
    );
    expect(emit(script(onToggleSneak(body, { priority: "monitor" })))).toBe(
      'on toggle sneak with priority monitor:\n    broadcast "x"\n',
    );
    expect(() => onCraft(body, { priority: "urgent" as never })).toThrow(RangeError);
    expect(() => onProjectileHit(body, { priority: "super" as never })).toThrow(RangeError);
  });
  it("the five core events are core language, not engine-only", () => {
    expect(isEngineOnlyScript(events4Script)).toBe(false);
    expect(
      isEngineOnlyScript(
        script(
          onConsume(body),
          onCraft(body),
          onProjectileHit(body),
          onToggleSneak(body),
          onInventoryDrag(body),
        ),
      ),
    ).toBe(false);
  });
  it("swap hand is engine-only: no .sk form, IR carries the event", () => {
    expect(isEngineOnlyScript(script(onSwapHand(body)))).toBe(true);
    expect(() => emit(script(onSwapHand(body)))).toThrow(/engine-only/);
    const ir = toIr(script(onSwapHand(body, { priority: "low" }))) as {
      body: { event?: string; priority?: string }[];
    };
    expect(ir.body[0]?.event).toBe("swapHand");
    expect(ir.body[0]?.priority).toBe("low");
  });
});

describe("event headers", () => {
  const body = [broadcast(str("x"))];
  it("join", () => {
    expect(emit(script(onJoin(body)))).toBe('on join:\n    broadcast "x"\n');
  });
  it("first join", () => {
    expect(emit(script(onFirstJoin(body)))).toBe('on first join:\n    broadcast "x"\n');
  });
  it("quit", () => {
    expect(emit(script(onQuit(body)))).toBe('on quit:\n    broadcast "x"\n');
  });
  it("chat", () => {
    expect(emit(script(onChat(body)))).toBe('on chat:\n    broadcast "x"\n');
  });
});
