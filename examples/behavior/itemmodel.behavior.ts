import { defineBehavior } from "../../src/behavior.js";
import { actorServer, expect } from "./actorserver.js";

// itemmodel.ts: the item_model component as the client gets it, as the
// script reads it, and after a restart. For the restart the suite boots a
// server of its own.

export default defineBehavior(async (t) => {
  if (t.mode !== "engine") return; // engine only
  const s = await actorServer(t, "itemmodel");
  /** Run a console command, and return what the script says with this label. */
  const says = async (command: string, label: string): Promise<string> =>
    (await s.ask(command, new RegExp(`\\b${label}: .*$`))).replace(/^.*?: /, "");
  const kept = (when: string, got: string, model: string): void =>
    expect(when, got, `2 book model=${model}`);
  try {
    await s.boot();
    const bot = await s.context().connect("ModelBot");
    try {
      // What the client gets: the model next to the name and the amount.
      await bot.run("/immake", "immake: done");
      const info = await bot.inventoryItemInfo("book");
      expect("the model the client gets", info?.itemModel, "demo:relic");
      expect("the name the client gets", info?.customName, "Relic");
      expect("the amount the client gets", info?.count, 2);

      const from = await bot.run("/imcases", "imcases: done");
      for (const line of [
        "no namespace: 1 stone model=minecraft:relic",
        "twice: 3 stone model=demo:b",
        "emptied: 1 stone model=<none>",
        "unset: 1 stone model=<none>",
        "invalid: 1 stone model=demo:a",
        "number: 1 stone model=demo:a",
        "air: model=<none>",
        "base: 1 stick model=<none>",
        "built: 1 stick model=demo:wand",
        "built: name=Wand cmd=0",
        "model on the left: equal",
        "model on the right: different",
        "bare: 1 stone model=demo:bare",
        "no item: 5 <none>",
      ]) {
        await bot.waitNew(from, line);
      }
      // One warning for each text that is no id, however often it comes.
      await bot.run("/imcases", "imcases: done");
      expect("warnings", s.logged("is not a valid item model id", 0), 2);
    } finally {
      bot.disconnect();
    }

    // A change, a text that is no id, and both ways to take it away.
    kept("another model", await says("imset demo:relic/awake", "imset"), "demo:relic/awake");
    kept("no valid id", await says("imset demo:<none>", "imset"), "demo:relic/awake");
    kept("an empty text", await says("imclear", "imclear"), "<none>");
    kept("a model again", await says("imset demo:again", "imset"), "demo:again");
    kept("no value", await says("imunset", "imunset"), "<none>");
    const details = "name=Relic lore=Very old";
    expect("the rest stays", await says("imread", "imrest"), details);

    // The variable is saved with the model, and without one.
    kept("before the restart", await says("imset demo:saved", "imset"), "demo:saved");
    await s.passTicks(20); // the engine saves on the next tick
    await s.stop();
    await s.boot();
    kept("after the restart", await says("imread", "imread"), "demo:saved");
    expect("the rest after the restart", await says("imread", "imrest"), details);
    kept("cleared after the restart", await says("imclear", "imclear"), "<none>");
    await s.passTicks(20);
    await s.stop();
    await s.boot();
    kept("after the second restart", await says("imread", "imread"), "<none>");
  } finally {
    await s.close();
  }
});
