// verify must fix the world before the first suite and put it back
// before every suite; only the commands the server reads show that.
import { expect, it } from "vitest";
import { setupCliEntryFixture } from "./fixture.js";

const fixture = setupCliEntryFixture();

it("fixes the world once and resets it before each suite", () => {
  const { received, output } = fixture.verifyEngineFailure("nothing", "");
  const steps = received.flatMap(
    (line) => /^(?:say .*|minecraft:(?:gamerule spawn_mobs|difficulty) .*)$/.exec(line) ?? [],
  );
  expect(steps, output).toEqual([
    "minecraft:gamerule spawn_mobs false",
    "minecraft:difficulty peaceful",
    "say one",
    "minecraft:difficulty peaceful",
    "say two",
  ]);
}, 120_000);
