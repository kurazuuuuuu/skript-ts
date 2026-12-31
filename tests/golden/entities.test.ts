import { describe, expect, it } from "vitest";
import {
  dropItem,
  emit,
  item,
  locationOf,
  num,
  onJoin,
  player,
  playSound,
  script,
  spawnEntity,
  withAmount,
} from "../../src/index.js";
import { entityTypesScript } from "../../examples/entitytypes.js";
import { conversionsScript } from "../../examples/conversions.js";
import { entityScript } from "../../examples/entity.js";
import { fixture } from "./fixture.js";

describe("whole sample programs (golden fixtures)", () => {
  it("entity", () => {
    expect(emit(entityScript)).toBe(fixture("entity.sk"));
  });
  it("entity types", () => {
    expect(emit(entityTypesScript)).toBe(fixture("entitytypes.sk"));
  });

  it("conversions", () => {
    expect(emit(conversionsScript)).toBe(fixture("conversions.sk"));
  });
});

describe("player state and effects (phase 19)", () => {
  it("spawn, drop and sound effects", () => {
    expect(
      emit(
        script(
          onJoin([
            spawnEntity("zombie", locationOf(player())),
            spawnEntity("cow", locationOf(player()), 2),
            spawnEntity("cave spider", locationOf(player())),
            dropItem(withAmount(item("diamond"), num(1)), locationOf(player())),
            playSound("block.note_block.pling", locationOf(player())),
            playSound("entity.player.levelup", player()),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        "    spawn zombie at location of player\n" +
        "    spawn 2 of cow at location of player\n" +
        "    spawn cave spider at location of player\n" +
        "    drop 1 of diamond at location of player\n" +
        '    play sound "block.note_block.pling" at location of player\n' +
        '    play sound "entity.player.levelup" at player\n',
    );
  });
});
