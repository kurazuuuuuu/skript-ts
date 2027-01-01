import { defineBehavior } from "../../src/behavior.js";
import type { BehaviorBot } from "../../src/behavior.js";

// Whether a player is still on the server, in both runtimes: while they
// are here, after they leave, and asked from a trigger that waited.
export default defineBehavior(async (t) => {
  const watcher = await t.connect("OnlineWatcher");
  let guest: BehaviorBot | null = null;
  const guestJoins = async (): Promise<BehaviorBot> =>
    (guest = await t.connect("OnlineGuest", { respawn: false }));
  try {
    const expectSaid = async (command: string, expected: string[]): Promise<void> => {
      const mark = watcher.messages.length;
      await t.console(command);
      const said = (): string[] =>
        watcher.messages.slice(mark).filter((line) => line.startsWith("online "));
      for (let i = 0; i < 100 && said().length < expected.length; i++) await t.sleep(50);
      if (said().join("\n") !== expected.join("\n")) {
        throw new Error(
          `/${command} must say\n${expected.join("\n")}\nbut said\n${said().join("\n")}`,
        );
      }
    };

    const first = await guestJoins();
    const kept = first.waitForMessage("online: kept");
    first.chat("/onkeep");
    await kept;

    await expectSaid("oncheck", [
      "online guest: here",
      "online guest: still here",
      "online nobody: gone",
      "online console: gone",
      "online console not: gone",
    ]);

    // The guest leaves: the kept player is no longer online.
    first.disconnect();
    guest = null;
    for (let i = 0; i < 100; i++) {
      const mark = watcher.messages.length;
      await t.console("execute unless entity @a[name=OnlineGuest] run say gone-check");
      if (watcher.messages.slice(mark).some((line) => line.includes("gone-check"))) break;
      await t.sleep(100);
    }
    await expectSaid("oncheck", [
      "online guest: gone",
      "online guest: not here",
      "online nobody: gone",
      "online console: gone",
      "online guest not: gone",
      "online console not: gone",
    ]);

    // Back again: the kept variable is that player again.
    const back = await guestJoins();
    await t.sleep(1000);
    await expectSaid("oncheck", [
      "online guest: here",
      "online guest: still here",
      "online nobody: gone",
      "online console: gone",
      "online console not: gone",
    ]);

    // A trigger that waited asks again: still here when nobody left.
    const answered = back.waitForMessage("online after wait: here");
    back.chat("/onwaitback");
    await answered;

    // And gone when the player left while the trigger was waiting: the
    // answer is broadcast, so the watcher still hears it.
    const gone = watcher.waitForMessage("online after wait: gone");
    back.chat("/onwaitback");
    await t.sleep(500);
    back.disconnect();
    guest = null;
    await gone;
  } finally {
    (guest as BehaviorBot | null)?.disconnect();
    watcher.disconnect();
  }
});
