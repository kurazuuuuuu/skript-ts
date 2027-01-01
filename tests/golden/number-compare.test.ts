import { describe, expect, it } from "vitest";
import { emit } from "../../src/index.js";
import { numberCompareScript } from "../../examples/numbercompare.js";
import {
  equalValues,
  formatNumber,
  arithmetic,
  math,
  numberRelation,
} from "../../src/preview/values.js";
import { Store } from "../../src/preview/store.js";
import { fixture } from "./fixture.js";

describe("comparing numbers", () => {
  it("the sample program", () => {
    expect(emit(numberCompareScript)).toBe(fixture("numbercompare.sk"));
  });

  it("is the same in the preview", () => {
    expect(equalValues(0.1 + 0.2, 0.3)).toBe(true);
    expect(numberRelation(9e-11, 0)).toBe(0);
    expect(numberRelation(0, 1e-10)).toBe(-1);
    expect(numberRelation(1_000_000.00001, 1_000_000)).toBe(1);
    expect(numberRelation(Infinity, Infinity)).toBe(0);
    expect(numberRelation(NaN, NaN)).toBeNull();
    expect(formatNumber(-0)).toBe("-0");
    expect(formatNumber(-0.001)).toBe("-0");
    expect(formatNumber(arithmetic("*", 0, -1) as number)).toBe("0");
    expect(formatNumber(arithmetic("*", 0, -1.5) as number)).toBe("-0");
    for (const args of [[-0.4], [-0.001, 2], [-4, -1]]) {
      expect(Object.is(math("round", args), 0)).toBe(true);
    }
    expect(Object.is(math("ceil", [-0.5]), 0)).toBe(true);
    expect(Object.is(math("floor", [-0]), 0)).toBe(true);
    const list = new Store(false);
    list.set("seen::0", "zero");
    list.set("seen::-0", "negative");
    expect(list.entries("seen")).toEqual([
      [-0, "negative"],
      [0, "zero"],
    ]);
  });
});
