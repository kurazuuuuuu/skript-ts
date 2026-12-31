import { describe, expect, it } from "vitest";
import {
  addTo,
  applyPotion,
  broadcast,
  emit,
  equals,
  experienceOf,
  fmt,
  foodLevelOf,
  gameModeOf,
  gameModeType,
  heal,
  healthOf,
  ifElse,
  isEngineOnlyScript,
  lastSpawnedEntity,
  levelOf,
  localVar,
  locationOf,
  maxHealthOf,
  num,
  onJoin,
  player,
  playSound,
  removeFrom,
  removePotion,
  script,
  saturationOf,
  set,
  setExperience,
  setFoodLevel,
  setGameMode,
  setHealth,
  setLevel,
  setMaxHealth,
  setSaturation,
  spawnEntity,
  str,
  variable,
  victim,
} from "../../src/index.js";
import { stateScript } from "../../examples/state.js";
import { fixture } from "./fixture.js";

describe("whole sample programs (golden fixtures)", () => {
  it("state", () => {
    expect(emit(stateScript)).toBe(fixture("state.sk"));
  });
});

describe("player state and effects (phase 19)", () => {
  it("state expressions in value position", () => {
    expect(
      emit(
        script(
          onJoin([
            set(localVar("h"), healthOf(player())),
            set(localVar("m"), maxHealthOf(player())),
            set(localVar("f"), foodLevelOf(player())),
            set(localVar("s"), saturationOf(player())),
            set(localVar("g"), gameModeOf(player())),
            set(localVar("x"), experienceOf(player())),
            set(localVar("l"), levelOf(player())),
            set(localVar("e"), lastSpawnedEntity()),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        "    set {_h} to health of player\n" +
        "    set {_m} to max health of player\n" +
        "    set {_f} to food level of player\n" +
        "    set {_s} to saturation of player\n" +
        "    set {_g} to gamemode of player\n" +
        "    set {_x} to experience of player\n" +
        "    set {_l} to level of player\n" +
        "    set {_e} to last spawned entity\n",
    );
  });
  it("state expressions interpolate into texts", () => {
    expect(
      emit(
        script(onJoin([broadcast(fmt("hp=", healthOf(player()), " gm=", gameModeOf(player())))])),
      ),
    ).toBe('on join:\n    broadcast "hp=%health of player% gm=%gamemode of player%"\n');
  });
  it("gamemode comparisons use the bare literal", () => {
    expect(
      emit(
        script(
          onJoin([
            ifElse(equals(gameModeOf(player()), gameModeType("creative")), [broadcast(str("c"))]),
          ]),
        ),
      ),
    ).toBe('on join:\n    if gamemode of player is creative:\n        broadcast "c"\n');
  });
  it("state set statements and heal", () => {
    expect(
      emit(
        script(
          onJoin([
            setHealth(player(), num(6)),
            setMaxHealth(player(), num(15)),
            setFoodLevel(player(), num(4)),
            setSaturation(player(), num(2.5)),
            setGameMode(player(), "creative"),
            setExperience(player(), num(50)),
            setLevel(player(), num(2)),
            heal(player()),
            heal(player(), num(2)),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        "    set health of player to 6\n" +
        "    set max health of player to 15\n" +
        "    set food level of player to 4\n" +
        "    set saturation of player to 2.5\n" +
        "    set gamemode of player to creative\n" +
        "    set experience of player to 50\n" +
        "    set level of player to 2\n" +
        "    heal player\n" +
        "    heal player by 2\n",
    );
  });
  it("generic add / remove changers over state expressions", () => {
    expect(
      emit(
        script(
          onJoin([
            addTo(experienceOf(player()), num(41)),
            addTo(healthOf(victim()), num(1)),
            removeFrom(foodLevelOf(player()), num(3)),
            removeFrom(levelOf(player()), num(1)),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        "    add 41 to experience of player\n" +
        "    add 1 to health of victim\n" +
        "    remove 3 from food level of player\n" +
        "    remove 1 from level of player\n",
    );
  });
  it("potion apply and remove forms", () => {
    expect(
      emit(
        script(
          onJoin([
            applyPotion(player(), "speed"),
            applyPotion(player(), "regeneration", { durationSeconds: 6 }),
            applyPotion(player(), "speed", { level: 2, durationSeconds: 10 }),
            applyPotion(player(), "instant health"),
            applyPotion(player(), "swiftness"),
            removePotion(player(), "poison"),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        "    apply speed to player\n" +
        "    apply regeneration to player for 6 seconds\n" +
        "    apply speed 2 to player for 10 seconds\n" +
        "    apply instant health to player\n" +
        "    apply swiftness to player\n" +
        "    remove poison from player\n",
    );
  });
  it("api guards: gamemode, potion, spawn and sound validation", () => {
    expect(() => gameModeType("hardcore" as never)).toThrow(RangeError);
    expect(() => setGameMode(player(), "hardcore" as never)).toThrow(RangeError);
    expect(() => applyPotion(player(), "swiftnes")).toThrow(RangeError);
    expect(() => applyPotion(player(), "speed", { level: 0 })).toThrow(RangeError);
    expect(() => applyPotion(player(), "speed", { level: 1.5 })).toThrow(RangeError);
    expect(() => applyPotion(player(), "speed", { durationSeconds: 0 })).toThrow(RangeError);
    expect(() => applyPotion(player(), "speed", { durationSeconds: -3 })).toThrow(RangeError);
    expect(() => removePotion(player(), "glow")).toThrow(RangeError);
    expect(() => spawnEntity("zombie!", locationOf(player()))).toThrow(RangeError);
    expect(() => spawnEntity("zombie", locationOf(player()), 0)).toThrow(RangeError);
    expect(() => spawnEntity("zombie", locationOf(player()), 1.5)).toThrow(RangeError);
    expect(() => playSound("bad name", locationOf(player()))).toThrow(RangeError);
    expect(() => playSound("", locationOf(player()))).toThrow(RangeError);
    expect(() => addTo(variable("x"), num(1))).toThrow(RangeError);
    expect(() => removeFrom(saturationOf(player()), num(1))).toThrow(RangeError);
    // Potion names canonicalize (case and spacing).
    expect(emit(script(onJoin([applyPotion(player(), " Fire  Resistance ")])))).toBe(
      "on join:\n    apply fire resistance to player\n",
    );
  });
  it("the state sample is core language, not engine-only", () => {
    expect(isEngineOnlyScript(stateScript)).toBe(false);
  });
});
