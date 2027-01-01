import { defineBehavior } from "../../src/behavior.js";

// samples: none

// The tools of src/behavior.ts themselves, against the real server:
// what they assume of its answers and packets (the wording of
// `execute if entity`, the unknown-command reply, click events, names,
// kick reasons) is what a new server version would change.
export default defineBehavior(async (t) => {
  const must = (condition: boolean, what: string): void => {
    if (!condition) throw new Error(what);
  };
  const failure = (promise: Promise<unknown>): Promise<string> =>
    promise.then(
      () => "(it passed)",
      (err: unknown) => String(err),
    );

  const bot = await t.connect("ToolBot");
  try {
    await t.console("tp ToolBot 600.5 -60 600.5");

    // -- Messages: an old one does not count, a string is the whole one. --
    const start = bot.mark();
    await t.console('tellraw ToolBot "tools one"');
    const first = await bot.waitNew(start, "tools one");
    must(Date.now() - first.at < 5_000, "a message must carry its arrival time");
    const later = bot.mark();
    await failure(bot.waitNew(later, "tools one", 300)).then((said) =>
      must(said.includes("timed out"), `an old message must not count: ${said}`),
    );
    must(
      (await failure(bot.waitNew(start, "tools", 300))).includes("tools one"),
      "a string must be the whole message, and the timeout must show what came",
    );
    await bot.expectNone(later, /tools/);
    must(
      (await failure(bot.expectNone(start, /tools/))).includes("unexpected message: tools one"),
      "expectNone must find the message",
    );

    // -- Chat is handled on the side: no marker before its effect is seen. --
    const talk = bot.mark();
    bot.chat("tools hello");
    must(
      (await failure(bot.expectNone(talk, /oops/))).includes('chat message "tools hello"'),
      "a marker must not speak for a chat message",
    );
    await bot.waitNew(talk, /tools hello$/);
    await bot.expectNone(talk, /oops|HERE/);

    // -- A click on chat text. --
    const buttons = bot.mark();
    await t.console(
      `tellraw ToolBot ["Quest: ",{text:"[Accept]",color:"green",click_event:{action:"run_command",command:"/tools-accept"}}," ",{text:"[Edit]",click_event:{action:"suggest_command",command:"/tools-edit"}}]`,
    );
    const accept = await bot.clickChat(buttons, "[Accept]");
    must(accept.value === "/tools-accept", `wrong click: ${JSON.stringify(accept)}`);
    // There is no such command, which is how it shows that it was sent.
    await bot.waitNew(buttons, /tools-accept<--\[HERE\]$/);
    const edit = await bot.clickChat(buttons, "[Edit]");
    must(edit.action === "suggest_command", `wrong click: ${JSON.stringify(edit)}`);
    await bot.expectNone(buttons, /tools-edit<--/);

    // -- Entities, as the server and as the bot sees them. --
    const guide = "@e[type=minecraft:villager,tag=tools]";
    await t.console(`kill ${guide}`);
    await t.waitForNoEntity(guide);
    await t.console(
      'summon villager 603.5 -60 600.5 {NoAI:1b,Tags:["tools"],CustomName:{text:"Guide",color:"gold"}}',
    );
    await t.waitForEntity(guide);
    must((await t.entityCount(guide)) === 1, "one villager must count as one");
    must(
      (await Promise.all([guide, "@e[tag=tools-none]", guide].map(t.entityCount))).join() ===
        "1,0,1",
      "questions asked at the same time must get their own answers",
    );
    const seen = await t.waitUntil(
      "the villager in sight",
      () => bot.visibleEntities(),
      (all) => all.some((entity) => entity.type === "villager" && entity.name === "Guide"),
    );
    const { position } = seen.find((entity) => entity.name === "Guide")!;
    must(Math.abs(position.x - 603.5) < 0.1, `wrong position: ${JSON.stringify(position)}`);
    // A second one, nearer, and so behind the first in every other order.
    await t.console(
      'summon villager 602.5 -60 600.5 {NoAI:1b,Tags:["tools"],CustomName:{text:"Helper"}}',
    );
    must((await t.entityCount(guide)) === 2, "two villagers must count as two");
    const both = await t.waitUntil(
      "both villagers in sight",
      () => bot.visibleEntities().map((entity) => entity.name ?? entity.type),
      (names) => names.includes("Guide") && names.includes("Helper"),
    );
    must(both.indexOf("Helper") < both.indexOf("Guide"), `nearest first: ${both.join(", ")}`);
    must(!both.includes("ToolBot"), `the bot does not see itself: ${both.join(", ")}`);
    await t.console(`kill ${guide}`);
    await t.waitForNoEntity(guide);
    must(
      (await failure(t.entityCount("@e[type=nonsense]"))).includes("bad selector"),
      "a selector the server refuses must not count as no entity",
    );
    must(
      (
        await failure(
          t.waitUntil(
            "the moon",
            () => 7,
            (n) => n === 8,
            200,
          ),
        )
      ).includes("last seen: 7"),
      "a timeout must show the last value",
    );

    // -- A kick ends every wait at once, with its reason. --
    const waiting = Promise.all([
      failure(bot.waitNew(bot.mark(), "never", 20_000)),
      failure(bot.expectInventoryItem("bedrock", 20_000)),
      failure(t.waitUntil("nothing", () => false, undefined, 20_000)),
    ]);
    const kickedAt = Date.now();
    await t.console("kick ToolBot tools are done");
    for (const said of await waiting) {
      must(said.includes("kicked: tools are done"), `the reason must be named: ${said}`);
    }
    must(Date.now() - kickedAt < 5_000, "a kick must end the waits at once");
    must(bot.lost()?.includes("tools are done") === true, `lost: ${bot.lost()}`);
  } finally {
    bot.disconnect();
  }
});
