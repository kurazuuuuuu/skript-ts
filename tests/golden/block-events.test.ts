import { describe, expect, it } from "vitest";
import {
  broadcast,
  cancelEvent,
  clickedEntity,
  clickedHand,
  emit,
  emitIr,
  fmt,
  isEngineOnlyScript,
  onBlockBreak,
  onBlockPlace,
  onDamage,
  onLeftClick,
  onPickup,
  onRightClick,
  script,
  set,
  str,
  typeOf,
  variable,
} from "../../src/index.js";
import { clickHandsScript } from "../../examples/clickhands.js";
import { clicksScript } from "../../examples/clicks.js";
import { fixture } from "./fixture.js";

describe("gameplay events (phase 14)", () => {
  const body = [broadcast(str("x"))];
  it("event headers", () => {
    expect(emit(script(onBlockBreak(body)))).toBe('on block break:\n    broadcast "x"\n');
    expect(emit(script(onBlockPlace(body)))).toBe('on block place:\n    broadcast "x"\n');
    expect(emit(script(onRightClick(body)))).toBe('on right click:\n    broadcast "x"\n');
    expect(emit(script(onLeftClick(body)))).toBe('on left click:\n    broadcast "x"\n');
    expect(emit(script(onDamage(body)))).toBe('on damage:\n    broadcast "x"\n');
  });
});

describe("event filters and more events (phase 16)", () => {
  const body = [broadcast(str("x"))];
  it("filtered block headers", () => {
    expect(emit(script(onBlockBreak(body, { block: "stone" })))).toBe(
      'on block break of stone:\n    broadcast "x"\n',
    );
    expect(emit(script(onBlockBreak(body, { block: ["stone", "dirt"] })))).toBe(
      'on block break of stone or dirt:\n    broadcast "x"\n',
    );
    expect(emit(script(onBlockPlace(body, { block: ["stone", "dirt", "gravel"] })))).toBe(
      'on block place of stone, dirt or gravel:\n    broadcast "x"\n',
    );
  });
  it("filtered click headers: block, entity and held item slots", () => {
    expect(emit(script(onRightClick(body, { block: "stone" })))).toBe(
      'on right click on stone:\n    broadcast "x"\n',
    );
    expect(emit(script(onRightClick(body, { entity: "villager" })))).toBe(
      'on right click on villager:\n    broadcast "x"\n',
    );
    expect(emit(script(onRightClick(body, { block: "stone", item: "stick" })))).toBe(
      'on right click on stone with stick:\n    broadcast "x"\n',
    );
    expect(emit(script(onLeftClick(body, { item: "stick" })))).toBe(
      'on left click with stick:\n    broadcast "x"\n',
    );
  });
  it("clicked entity in value and string positions", () => {
    expect(
      emit(
        script(
          onRightClick([
            set(variable("c"), clickedEntity()),
            broadcast(fmt("clicked ", clickedEntity(), " / ", typeOf(clickedEntity()))),
          ]),
        ),
      ),
    ).toBe(
      "on right click:\n" +
        "    set {c} to clicked entity\n" +
        '    broadcast "clicked %clicked entity% / %type of clicked entity%"\n',
    );
  });
  it("filter validation", () => {
    expect(() => onBlockBreak(body, { block: [] })).toThrow(RangeError);
    expect(() => onBlockBreak(body, { block: "  " })).toThrow(RangeError);
    expect(() => onDamage(body, { victim: ["player", ""] })).toThrow(RangeError);
    expect(() => onRightClick(body, { block: "stone", entity: "zombie" })).toThrow(RangeError);
    expect(() => onPickup(body, { block: "stone" } as unknown as { item: string })).toThrow(
      RangeError,
    );
    // An empty options object is the unfiltered event.
    expect(emit(script(onBlockBreak(body, {})))).toBe('on block break:\n    broadcast "x"\n');
  });
});

describe("the hand of a click", () => {
  const body = [broadcast(str("x"))];
  it("emits the samples", () => {
    expect(isEngineOnlyScript(clicksScript)).toBe(false);
    expect(emit(clicksScript)).toBe(fixture("clicks.sk"));
    expect(isEngineOnlyScript(clickHandsScript)).toBe(true);
    expect(JSON.parse(emitIr(clickHandsScript))).toEqual(JSON.parse(fixture("clickhands.ir.json")));
  });
  it("has no Skript form for the hand", () => {
    const off = script(onRightClick([cancelEvent()], { hand: "off" }));
    expect(isEngineOnlyScript(off)).toBe(true);
    expect(() => emit(off)).toThrow(/the "hand" option of 'rightClick' is engine-only/);
    expect(isEngineOnlyScript(script(onRightClick((ctx) => [broadcast(ctx.clickedHand())])))).toBe(
      true,
    );
    expect(() => emit(script(onRightClick([broadcast(clickedHand())])))).toThrow(/engine-only/);
  });
  it("leaves handlers without a hand as they were", () => {
    expect(onRightClick(body, {})).not.toHaveProperty("filter");
    expect(emit(script(onRightClick(body, { item: "stick", priority: "low" })))).toBe(
      'on right click with stick with priority low:\n    broadcast "x"\n',
    );
  });
  it("takes a hand on right clicks only", () => {
    expect(() => onRightClick(body, { hand: "left" as "main" })).toThrow(/unknown hand "left"/);
    expect(() => onLeftClick(body, { hand: "main" } as object)).toThrow(/no "hand" filter slot/);
  });
});
