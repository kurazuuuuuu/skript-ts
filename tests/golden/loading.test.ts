import { describe, expect, it } from "vitest";
import { broadcast, emit, onLoad, script } from "../../src/index.js";
import { onLoadScript } from "../../examples/onload.js";
import { fixture } from "./fixture.js";

describe("onLoad", () => {
  it("is Skript's load event", () => {
    expect(emit(script(onLoad([broadcast("ready")])))).toBe('on load:\n    broadcast "ready"\n');
  });

  it("the sample program", () => {
    expect(emit(onLoadScript)).toBe(fixture("onload.sk"));
  });
});
