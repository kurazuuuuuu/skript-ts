import { defineBehavior } from "../../src/behavior.js";

// inventory.ts (feedback lane D): the inventory operations
// against the probed Skript 2.17.1 semantics, with IDENTICAL
// expectations in both modes — directional meta matching for
// has / count / remove (armor and offhand included), partial
// remove in slot order, and the storage-only exact-similarity
// capacity rule for can hold.
//
// /invsetup lays out 5 plain diamonds, 2 diamonds named "Gem"
// and 3 iron ingots. Command pacing: every step waits for the
// sample's reply message before sending the next command.
export default defineBehavior(async (t) => {
  const bot = await t.connect("InvBot");
  // Send a command and wait for its replies. Only messages newer than the
  // command count: the same text may have arrived before, and
  // waitForMessage would take that for the answer.
  const ask = async (command: string, ...replies: string[]): Promise<void> => {
    const from = bot.messages.length;
    bot.chat(command);
    for (const reply of replies) {
      const deadline = Date.now() + 15_000;
      while (!bot.messages.slice(from).includes(reply)) {
        if (Date.now() >= deadline) {
          const fresh = bot.messages.slice(from).join(" | ") || "(none)";
          throw new Error(`no "${reply}" after ${command}; fresh messages: ${fresh}`);
        }
        await t.sleep(50);
      }
    }
  };
  try {
    await t.console("clear InvBot");
    await ask("/invsetup", "invsetup: done");
    await ask(
      "/invcheck",
      // Bare-pattern count includes the named stacks (5 + 2);
      // the named pattern counts only its own.
      "invcheck: count=7 gem=2",
      "invcheck: has7 yes",
      "invcheck: has8 no",
      "invcheck: hasgem3 no",
      "invcheck: noemerald yes",
      // Capacity: 59 merge room in the partial plain stack plus
      // 33 empty slots x 64 = 2171; swords fit one per empty slot.
      "invcheck: can2171 yes",
      "invcheck: can2172 no",
      "invcheck: swords33 yes",
      "invcheck: swords34 no",
    );
    // Remove takes from the earliest slot first: the plain
    // stack drops 5 -> 1, the named stack is untouched.
    await ask("/invremove", "invremove: count=3 gem=2");
    // Partial remove: asking for 100 with 3 held leaves 0.
    await ask("/invpartial", "invpartial: count=0");
    // Remove-all clears every matching stack and nothing else
    // (the second /invsetup merges the iron into one stack of 6).
    await ask("/invsetup", "invsetup: done");
    await ask("/invremoveall", "invremoveall: count=0 iron=6");
    // Armor and offhand COUNT for has / count / remove but not
    // for capacity: 2 diamonds on the head + 4 in the offhand
    // read as 6 held, while storage capacity stays 35 free
    // slots x 64 = 2240 (one storage slot holds the iron).
    await t.console("item replace entity InvBot armor.head with diamond 2");
    await t.console("item replace entity InvBot weapon.offhand with diamond 4");
    await ask("/invcount", "invcount: count=6", "invcount: can2240 yes", "invcount: can2241 no");
    await ask("/invremoveall", "invremoveall: count=0 iron=6");
    // Items with no item form (issue #269), measured on Skript
    // 2.17.1: writing one clears the slot / equipment (air),
    // exactly like writing no value; giving one adds nothing.
    await ask(
      "/invwall",
      "invwall: slot0=diamond",
      "invwall: after-wall slot0 set type=air",
      "invwall: after-unset slot0 set type=air",
      "invwall: after-wall-equip set type=air",
      "invwall: give-wall torch-count=0",
      "invwall: done",
    );
  } finally {
    bot.disconnect();
  }
});
