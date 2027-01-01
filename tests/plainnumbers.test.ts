import { describe, expect, it } from "vitest";
import {
  addTo,
  asNum,
  addToSlot,
  blockAt,
  broadcast,
  chance,
  chestInventory,
  cylinder,
  dateFromUnix,
  defineFn,
  enchantSlot,
  eventInventory,
  firstChars,
  heal,
  healthOf,
  item,
  localVar,
  location,
  loopRange,
  loopTimes,
  num,
  offsetLocation,
  onJoin,
  openGui,
  param,
  player,
  relativeBlock,
  removeFrom,
  removeFromSlot,
  returnValue,
  script,
  setAttribute,
  setBlockAt,
  setBossBarProgress,
  bossBar,
  setExperience,
  setFishingApproachAngle,
  setFoodLevel,
  setHealth,
  setItemAmount,
  setLevel,
  setMaxHealth,
  setSaturation,
  setSlot,
  setVelocity,
  slotItem,
  sphere,
  str,
  substring,
  teleport,
  variable,
  wait,
  withAmount,
  world,
  emit,
  setBorderSize,
} from "../src/index.js";
import { fileLine } from "../src/addons/files/index.js";
import { onHttpResponse } from "../src/addons/http/index.js";
import { timerCreate } from "../src/addons/timers/index.js";

// Plain JavaScript numbers in number slots (NumArg): the builder
// normalizes a literal to the same { kind: "number", value } node
// num() builds, so literal and num() forms build identical ASTs
// (and therefore identical .sk / IR). The withLoc call-site is the
// only difference between two builds in a test, so comparisons
// strip it.
function stripLoc(value: unknown): unknown {
  return JSON.parse(
    JSON.stringify(value, (key, v: unknown) => (key === "loc" ? undefined : v)),
  ) as unknown;
}

function sameBuild(literal: unknown, wrapped: unknown): void {
  expect(stripLoc(literal)).toEqual(stripLoc(wrapped));
}

describe("plain numbers in number slots (NumArg)", () => {
  it("coordinates: location / offsetLocation", () => {
    sameBuild(location(1, 2, 3), location(num(1), num(2), num(3)));
    sameBuild(
      location(1.5, -2, 3, world("world")),
      location(num(1.5), num(-2), num(3), world("world")),
    );
    sameBuild(location(variable("x"), 2, 3), location(variable("x"), num(2), num(3)));
    const loc = location(1, 2, 3);
    sameBuild(offsetLocation(loc, 0, 1, 0), offsetLocation(loc, num(0), num(1), num(0)));
  });

  it("shapes and inventories: sphere / cylinder / chestInventory / openGui", () => {
    const loc = location(1, 2, 3);
    sameBuild(sphere(loc, 5), sphere(loc, num(5)));
    sameBuild(cylinder(loc, 5, 10), cylinder(loc, num(5), num(10)));
    sameBuild(chestInventory(3), chestInventory(num(3)));
    sameBuild(openGui(player(), 3), openGui(player(), num(3)));
  });

  it("control flow: wait / loopTimes / loopRange / chance", () => {
    sameBuild(wait(2, "ticks"), wait(num(2), "ticks"));
    sameBuild(loopTimes(3, [broadcast("x")]), loopTimes(num(3), [broadcast("x")]));
    sameBuild(loopRange(1, 10, [broadcast("x")]), loopRange(num(1), num(10), [broadcast("x")]));
    expect(stripLoc(chance(0.5))).toEqual(stripLoc(chance(num(0.5))));
  });

  it("entity state setters", () => {
    sameBuild(setHealth(player(), 20), setHealth(player(), num(20)));
    sameBuild(setMaxHealth(player(), 20), setMaxHealth(player(), num(20)));
    sameBuild(setFoodLevel(player(), 20), setFoodLevel(player(), num(20)));
    sameBuild(setSaturation(player(), 5), setSaturation(player(), num(5)));
    sameBuild(setExperience(player(), 100), setExperience(player(), num(100)));
    sameBuild(setLevel(player(), 30), setLevel(player(), num(30)));
    sameBuild(heal(player(), 2), heal(player(), num(2)));
    sameBuild(setVelocity(player(), 0, 1, 0), setVelocity(player(), num(0), num(1), num(0)));
    sameBuild(
      setAttribute(player(), "follow range", 16),
      setAttribute(player(), "follow range", num(16)),
    );
    sameBuild(addTo(healthOf(player()), 2), addTo(healthOf(player()), num(2)));
    sameBuild(removeFrom(healthOf(player()), 1), removeFrom(healthOf(player()), num(1)));
    sameBuild(setFishingApproachAngle("min", 45), setFishingApproachAngle("min", num(45)));
  });

  it("items, slots and text positions", () => {
    sameBuild(withAmount(item("stone"), 5), withAmount(item("stone"), num(5)));
    sameBuild(slotItem(eventInventory(), 0), slotItem(eventInventory(), num(0)));
    sameBuild(
      setSlot(eventInventory(), 0, item("stone")),
      setSlot(eventInventory(), num(0), item("stone")),
    );
    sameBuild(
      addToSlot(eventInventory(), 1, item("stone")),
      addToSlot(eventInventory(), num(1), item("stone")),
    );
    sameBuild(
      removeFromSlot(eventInventory(), 1, item("stone")),
      removeFromSlot(eventInventory(), num(1), item("stone")),
    );
    sameBuild(
      enchantSlot(eventInventory(), 0, "sharpness", 3),
      enchantSlot(eventInventory(), num(0), "sharpness", 3),
    );
    sameBuild(setItemAmount(localVar("i"), 3), setItemAmount(localVar("i"), num(3)));
    sameBuild(substring(str("hello"), 1, 3), substring(str("hello"), num(1), num(3)));
    sameBuild(firstChars(str("hello"), 2), firstChars(str("hello"), num(2)));
  });

  it("engine-builtin wrappers and misc number slots", () => {
    sameBuild(setBorderSize(world("world"), 100), setBorderSize(world("world"), num(100)));
    sameBuild(timerCreate("t", 30), timerCreate("t", num(30)));
    sameBuild(fileLine(str("f.txt"), 2), fileLine(str("f.txt"), num(2)));
    sameBuild(setBossBarProgress(bossBar(), 0.5), setBossBarProgress(bossBar(), num(0.5)));
    sameBuild(dateFromUnix(1700000000), dateFromUnix(num(1700000000)));
  });

  it("defineFn handle: singular and plural number parameters", () => {
    const one = defineFn("pnOne", [param("n", "number")], "number", [returnValue(num(1))]);
    sameBuild(one(5), one(num(5)));
    const many = defineFn("pnMany", [param("ns", "numbers")], "number", [returnValue(num(1))]);
    sameBuild(many(5), many(num(5)));
    sameBuild(many([1, 2]), many([num(1), num(2)]));
    sameBuild(many([1, num(2)]), many([num(1), num(2)]));
  });

  it("emitted .sk is identical for literal and num() forms", () => {
    const literal = emit(
      script(
        onJoin([
          setBlockAt(location(1, 2, 3), item("stone")),
          wait(2, "ticks"),
          loopTimes(3, [broadcast("x")]),
        ]),
      ),
    );
    const wrapped = emit(
      script(
        onJoin([
          setBlockAt(location(num(1), num(2), num(3)), item("stone")),
          wait(num(2), "ticks"),
          loopTimes(num(3), [broadcast("x")]),
        ]),
      ),
    );
    expect(literal).toBe(wrapped);
    expect(literal).toContain("location(1, 2, 3)");
  });

  it("relativeBlock still validates a plain-number amount at build time", () => {
    expect(() => relativeBlock(blockAt(location(1, 2, 3)), "above", 0)).toThrow(RangeError);
    expect(() => relativeBlock(blockAt(location(1, 2, 3)), "above", -1)).toThrow(RangeError);
  });
});

// Compile-time checks for NumArg slots. This function is never
// called; `pnpm typecheck` verifies it — each ts-expect-error
// directive fails the typecheck if its line ever becomes valid
// (the branding.test.ts convention). Plain numbers are accepted in
// number slots only: no other kind converts implicitly.
function plainNumberTypeChecks(): void {
  const needsNum = defineFn("pnNeedsNum", [param("n", "number")], "number", [returnValue(num(1))]);
  const needsNums = defineFn("pnNeedsNums", [param("ns", "numbers")], "number", [
    returnValue(num(1)),
  ]);

  // Accepted: plain numbers everywhere a number expression goes.
  location(1, 2.5, -3);
  location(1, 2, 3, world("world"));
  location(num(1), variable("y"), healthOf(player()));
  offsetLocation(location(1, 2, 3), 0, 1, 0);
  sphere(location(1, 2, 3), 5);
  cylinder(location(1, 2, 3), 5, 10);
  relativeBlock(blockAt(location(1, 2, 3)), "above", 2);
  chestInventory(3);
  wait(2, "ticks");
  loopTimes(3, []);
  loopRange(1, 10, []);
  chance(0.5);
  setHealth(player(), 20);
  heal(player(), 2);
  heal(player());
  withAmount(item("stone"), 5);
  slotItem(eventInventory(), 0);
  setBossBarProgress(bossBar(), 0.5);
  addTo(healthOf(player()), 2);
  dateFromUnix(1700000000);
  needsNum(5);
  needsNums(5);
  needsNums([1, 2]);
  needsNums([1, num(2)]);

  // Rejected: no implicit conversion for other kinds.
  // @ts-expect-error a plain string is not a coordinate
  location("1", 2, 3);
  // @ts-expect-error a text expression is not a coordinate
  location(str("1"), 2, 3);
  // @ts-expect-error a player is not a coordinate
  location(player(), 2, 3);
  // @ts-expect-error a boolean is not a coordinate
  location(1, 2, true);
  // @ts-expect-error a plain string is not a wait amount
  wait("2", "ticks");
  // @ts-expect-error a plain string is not a loop count
  loopTimes("3", []);
  // @ts-expect-error a plain string is not a radius
  sphere(location(1, 2, 3), "5");
  // @ts-expect-error a text expression is not a height
  cylinder(location(1, 2, 3), 5, str("10"));
  // @ts-expect-error a plain string is not a row count
  chestInventory("3");
  // @ts-expect-error a plain string is not a health value
  setHealth(player(), "20");
  // @ts-expect-error a plain string is not a heal amount
  heal(player(), "2");
  // @ts-expect-error a plain string is not a relative amount
  relativeBlock(blockAt(location(1, 2, 3)), "above", "2");
  // @ts-expect-error a plain string is not an item amount
  withAmount(item("stone"), "5");
  // @ts-expect-error a plain string is not a number argument
  needsNum("5");
  // @ts-expect-error a plain string is not a numbers argument
  needsNums("5");
  // @ts-expect-error a number is not a location
  teleport(player(), 5);
  // @ts-expect-error a world is not a place
  setBlockAt(world("world"), item("stone"));
  // @ts-expect-error a plain number is not an item to place
  setBlockAt(location(1, 2, 3), 5);

  // Maybe-branded values fill no definite number slot either
  // (assert presence with asNum first), including in the slots
  // that used to be plain Expr.
  onHttpResponse((ctx) => {
    // @ts-expect-error a Maybe status cannot fill a definite number slot
    sphere(location(1, 2, 3), ctx.httpStatus());
    sphere(location(1, 2, 3), asNum(ctx.httpStatus()));
    return [];
  });
}
void plainNumberTypeChecks;
