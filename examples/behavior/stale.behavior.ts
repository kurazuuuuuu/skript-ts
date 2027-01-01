import { defineBehavior } from "../../src/behavior.js";
import type { BehaviorBot } from "../../src/behavior.js";

// What a variable says about an entity that is gone and about a
// player who reconnects, in both runtimes (see examples/stale.ts).
// The cow lives in a far chunk that only `forceload` keeps loaded;
// every wait asks the server until it is so.

const COW = "@e[type=cow,tag=stalecow]";

export default defineBehavior(async (t) => {
  const watcher = await t.connect("StaleWatcher");
  let guest: BehaviorBot | null = null;
  const guestJoins = async (): Promise<BehaviorBot> =>
    (guest = await t.connect("StaleGuest", { respawn: false }));

  /** Run a console command and check the chat lines the program answers with, in order. */
  const expectSaid = async (command: string, expected: string[]): Promise<void> => {
    const mark = watcher.messages.length;
    await t.console(command);
    const said = (): string[] =>
      watcher.messages.slice(mark).filter((line) => line.startsWith("stale "));
    for (let i = 0; i < 100 && said().length < expected.length; i++) await t.sleep(50);
    if (said().join("\n") !== expected.join("\n")) {
      throw new Error(
        `/${command} must say\n${expected.join("\n")}\nbut said\n${said().join("\n")}`,
      );
    }
  };
  let asked = 0;
  /** Ask with `execute <condition>` until it holds. */
  const until = async (condition: string): Promise<void> => {
    const answer = `holds-${++asked}.`;
    const mark = watcher.messages.length;
    for (const end = Date.now() + 30_000; Date.now() < end;) {
      await t.console(`execute ${condition} run say ${answer}`);
      if (watcher.messages.slice(mark).some((line) => line.includes(answer))) return;
      await t.sleep(250);
    }
    throw new Error(`never true: execute ${condition}`);
  };

  /** Repeat /staleread until it says this: `@e` misses the cow a little before its chunk is unloaded. */
  const untilRead = async (expected: string): Promise<void> => {
    const mark = watcher.messages.length;
    for (const end = Date.now() + 30_000; Date.now() < end;) {
      await t.console("staleread");
      if (watcher.messages.slice(mark).includes(expected)) return;
      await t.sleep(250);
    }
    throw new Error(`/staleread never said "${expected}", last: ${watcher.messages.at(-1)}`);
  };

  try {
    await t.console("forceload add 8008 8008");
    await until("if loaded 8008 -60 8008");
    await t.console(`kill ${COW}`);
    await until(`unless entity ${COW}`);

    // -- The chunk goes away and comes back: the variable keeps the
    // old cow, which has no health any more. --
    await expectSaid("stalespawn", ["stale spawned: cow 4/5"]);
    await t.console("forceload remove 8008 8008");
    await untilRead("stale read: cow 0/5");
    await t.console("forceload add 8008 8008");
    await until(`if entity ${COW}`);
    await expectSaid("staleread", ["stale read: cow 0/5"]);
    const nothing = [
      "stale set: cow 0/5",
      "stale healed by 1: cow 0/5",
      "stale healed: cow 0/5",
      "stale lowered by 1: cow 0/5",
    ];
    await expectSaid("stalewrite", nothing);
    // The cow in the world is another object: still 4 hearts.
    await until(`if entity @e[type=cow,tag=stalecow,nbt={Health:8.0f}]`);
    await t.console(`kill ${COW}`);
    await until(`unless entity ${COW}`);

    // -- A living cow takes the same writes; a killed one does not. --
    await expectSaid("stalespawn", ["stale spawned: cow 4/5"]);
    await expectSaid("stalewrite", [
      "stale set: cow 3/5",
      "stale healed by 1: cow 4/5",
      "stale healed: cow 5/5",
      "stale lowered by 1: cow 4/5",
    ]);
    await t.console(`kill ${COW}`);
    await expectSaid("staleread", ["stale read: cow 0/5"]);
    await expectSaid("stalewrite", nothing);

    // -- A player leaves and comes back while a trigger waits. --
    const before = await guestJoins();
    await t.console("op StaleGuest");
    const waiting = before.waitForMessage("stale: waiting");
    before.chat("/stalewait");
    await waiting;
    await expectSaid("staleplayer", ["stale player: 10"]);
    before.disconnect();
    await until("unless entity @a[name=StaleGuest]");
    await expectSaid("staleplayer", ["stale player: 0"]);
    const after = await guestJoins();
    await expectSaid("staleplayer", ["stale player: 10"]);
    const greeted = Promise.all([
      after.waitForMessage("stale: hello from the local variable"),
      after.waitForMessage("stale: hello from the local list"),
    ]);
    greeted.catch(() => {}); // reported below, after the line before it
    await expectSaid("stalego", ["stale back: StaleGuest 10"]);
    await greeted;

    // -- Dead and not respawned: 3 hearts, healed by 2 from 0. For
    // the first second a dead player is still in the world, and a
    // health written then brings them back. --
    const seen = (count: number): Promise<unknown> =>
      t.waitUntil(
        `${count} other player(s) in sight`,
        () => watcher.visibleEntities().filter((entity) => entity.type === "player").length,
        (others) => others === count,
      );
    await t.console("tp StaleGuest StaleWatcher");
    await seen(1);
    await t.console("kill StaleGuest");
    await seen(0);
    await expectSaid("staleplayer", ["stale player: 0"]);
    await expectSaid("stalehealplayer", ["stale healed player: 0"]);
    await until("if entity @a[name=StaleGuest,nbt={Health:4.0f}]");
  } finally {
    (guest as BehaviorBot | null)?.disconnect();
    watcher.disconnect();
    await t.console("stalego");
    await t.console(`kill ${COW}`);
    await t.console("forceload remove 8008 8008");
  }
});
