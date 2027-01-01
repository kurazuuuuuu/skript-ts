// verify must fix the world before the first suite and put it back
// before every suite, and give the suites the server's log; only the
// commands the server reads show that.
import { expect, it } from "vitest";
import { setupCliEntryFixture } from "./fixture.js";

const fixture = setupCliEntryFixture();

it("fixes the world once, resets it before each suite and hands over the log", () => {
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
  // With the log at hand, console() waits for two answers instead of
  // for a fixed time.
  const from = received.indexOf("say one");
  expect(received.slice(from, from + 3), output).toEqual([
    "say one",
    "minecraft:seed",
    "minecraft:seed",
  ]);
}, 120_000);
