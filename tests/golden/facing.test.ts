import { describe, expect, it } from "vitest";
import {
  add,
  emit,
  fallDistanceOf,
  lastSpawnedEntity,
  location,
  localVar,
  onJoin,
  pitchOf,
  player,
  script,
  setFallDistance,
  yawOf,
} from "../../src/index.js";
import { facingScript } from "../../examples/facing.js";
import { fixture } from "./fixture.js";

describe("facing and falling", () => {
  it("reads the direction and the fall distance, and sets the latter", () => {
    expect(
      emit(
        script(
          onJoin([
            add(localVar("n"), yawOf(player())),
            add(localVar("n"), pitchOf(location(1, 2, 3))),
            add(localVar("n"), fallDistanceOf(lastSpawnedEntity())),
            setFallDistance(player(), 0),
          ]),
        ),
      ),
    ).toBe(
      [
        "on join:",
        "    add yaw of player to {_n}",
        "    add pitch of location(1, 2, 3) to {_n}",
        "    add fall distance of last spawned entity to {_n}",
        "    set fall distance of player to 0",
        "",
      ].join("\n"),
    );
  });

  it("the sample program", () => {
    expect(emit(facingScript)).toBe(fixture("facing.sk"));
  });
});
