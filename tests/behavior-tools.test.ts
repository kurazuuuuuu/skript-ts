import { EventEmitter } from "node:events";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  type BehaviorBot,
  type BehaviorRunnerContext,
  createBehaviorContext,
} from "../src/behavior.js";

// The waiting and checking tools of the behavior tests, with a stand-in
// for the bot. What the real server sends is not covered here.

class FakeBot extends EventEmitter {
  _client = Object.assign(new EventEmitter(), {
    write: (name: string, packet: { id: bigint }): void => {
      this.sent.push(name);
      setTimeout(() => this._client.emit("ping_response", packet), 20);
    },
  });
  username = "Bot";
  entity = { position: { x: 0, y: 0, z: 0 }, metadata: [] };
  entities = {};
  inventory = { items: () => [] };
  fish = (): Promise<void> => new Promise(() => {});
  sent: string[] = [];
  chat(text: string): void {
    this.sent.push(text);
    const name = /^\/(sync-\d+)$/.exec(text)?.[1];
    if (name !== undefined) setTimeout(() => this.say(`${name}<--[HERE]`), 20);
  }
  say(text: string, json: unknown = { text }): void {
    this.emit("messagestr", text, "system", { json });
  }
  quit(): void {
    this.emit("end");
  }
  end(): void {}
}

let fake: FakeBot;
vi.mock("mineflayer", () => ({
  createBot: ({ username }: { username: string }) => {
    fake = new FakeBot();
    fake.username = username;
    setTimeout(() => fake.emit("spawn"), 0);
    return fake;
  },
}));

let log: string[];
let answer: string;
/** What the console answers to a command, when not `answer`. */
let answers: Record<string, string>;
let t: BehaviorRunnerContext;
let bot: BehaviorBot;
beforeEach(async () => {
  log = [];
  answer = "";
  answers = {};
  t = createBehaviorContext({
    host: "",
    port: 0,
    version: "",
    console: (command) => {
      const said = answers[command] ?? answer;
      setTimeout(() => log.push(`[02:00:01 INFO]: ${said}`), 5);
    },
    serverDir: "",
    javaPath: "",
    logLines: () => log,
  });
  bot = await t.connect("Bot");
});

describe("messages after a mark", () => {
  it("does not take an older message for the answer", async () => {
    fake.say("balance=100");
    setTimeout(() => fake.say("balance=0"), 5);
    const from = bot.mark();
    await expect(bot.waitNew(from, "balance=100", 100)).rejects.toThrow(
      /timed out.*fresh messages: balance=0/,
    );
  });

  it("compares a string with the whole message, a RegExp with a part", async () => {
    fake.say("§avi=ABC");
    await expect(bot.waitNew(0, "vi=AB", 50)).rejects.toThrow(/timed out/);
    // A global RegExp keeps no position between messages.
    const part = /vi=AB/g;
    expect((await bot.waitNew(0, part)).msg).toBe("vi=ABC");
    expect((await bot.waitNew(0, part)).msg).toBe("vi=ABC");
  });

  it("run() returns the mark from before the command", async () => {
    fake.say("done");
    setTimeout(() => fake.say("done"), 10);
    expect(await bot.run("/go", "done")).toBe(1);
    expect(fake.sent).toEqual(["/go"]);
  });

  it("expectNone() sees what arrives before its marker", async () => {
    const from = bot.mark();
    await bot.expectNone(from, /oops/);
    setTimeout(() => fake.say("oops, late"), 5);
    await expect(bot.expectNone(from, /oops/)).rejects.toThrow("unexpected message: oops, late");
  });
});

describe("game time", () => {
  /** What the console gets, and when the server is done with each sprint. */
  const server = (finish: (run: number) => void) => {
    const commands: string[] = [];
    const context = createBehaviorContext({
      host: "",
      port: 0,
      version: "",
      console: (command) => finish(commands.push(command)),
      serverDir: "",
      javaPath: "",
      logLines: () => log,
    });
    return { commands, context };
  };
  const done = "[02:00:01 INFO]: Sprint completed with 3000 ticks per second, or 0.33 ms per tick";

  it("passes when the server has run the ticks, and the bots know", async () => {
    log.push(done); // an older one does not count
    const { commands, context } = server(() => {});
    const own = await context.connect("Bot");
    fake.sent = [];
    let passed = false;
    const pass = context.passTicks(100).then(() => (passed = true));
    await new Promise((r) => setTimeout(r, 60));
    // First, the server has received what the bot sent.
    expect([fake.sent, commands]).toEqual([["ping_request"], ["minecraft:tick sprint 100"]]);
    expect(passed).toBe(false);
    log.push("[02:00:01 INFO]: <Bot> Sprint completed with a friend", done);
    await pass;
    expect(fake.sent).toEqual(["ping_request", "ping_request"]);
    own.disconnect();
  });

  it("knows the end of a sprint as a newer server says it", async () => {
    const { commands, context } = server(() => log.push(done.replace("]: ", "]: System chat: ")));
    await context.passTicks(5);
    expect(commands).toEqual(["minecraft:tick sprint 5"]);
  });

  it("waits until the server has let go of a bot that disconnected", async () => {
    const { commands, context } = server(() => log.push(done));
    (await context.connect("Guest")).disconnect();
    await context.connect("Bot");
    const pass = context.passTicks(10);
    await new Promise((r) => setTimeout(r, 60));
    expect(commands).toEqual([]);
    log.push("[02:00:01 INFO]: Guest lost connection: Disconnected");
    await pass;
    expect(commands).toEqual(["minecraft:tick sprint 10"]);
  });

  it("runs one sprint at a time, because a second would cut it short", async () => {
    let open = 0;
    let most = 0;
    const { commands, context } = server(() => {
      most = Math.max(most, ++open);
      setTimeout(() => {
        open--;
        log.push(done);
      }, 30);
    });
    await Promise.all([context.passTicks(10), context.passTicks(20)]);
    expect(commands).toEqual(["minecraft:tick sprint 10", "minecraft:tick sprint 20"]);
    expect(most).toBe(1);
  });

  it("waits by the clock only when told to", async () => {
    const { commands, context } = server(() => {});
    const from = performance.now();
    await context.sleep(300);
    expect(performance.now() - from).toBeGreaterThan(290);
    expect(commands).toEqual([]);
  });
});

describe("sync", () => {
  it("does not take its own answers for a message", async () => {
    await bot.sync();
    fake.say("Chat disabled in client options.");
    await bot.expectNone(0, /./);
  });

  it("refuses to speak for a chat message nobody has seen the effect of", async () => {
    fake.say("earlier");
    bot.chat("a bad word");
    await bot.waitNew(0, "earlier");
    await expect(bot.expectNone(0, /oops/)).rejects.toThrow('chat message "a bad word"');
    setTimeout(() => fake.say("Mind your language"), 5);
    await bot.waitNew(0, "Mind your language");
    await bot.expectNone(0, /oops/);
  });
});

describe("clickChat", () => {
  const button = (label: string, click_event: object): object => ({ text: label, click_event });

  it("runs the command of the newest text with that label", async () => {
    fake.say("[Yes]", button("[Yes]", { action: "run_command", command: "/old" }));
    fake.say("Sure? [Yes] [No]", {
      extra: [
        { "": "Sure? " },
        button("[Yes]", { action: "run_command", command: "answer yes" }),
        button("[No]", { action: "run_command", command: "/answer no" }),
      ],
    });
    expect(await bot.clickChat(0, "[Yes]")).toEqual({ action: "run_command", value: "answer yes" });
    expect(fake.sent).toEqual(["/answer yes"]);
  });

  it("clears the open chat when clicking a message that is not older than it", async () => {
    const go = { action: "run_command", command: "/go" };
    fake.say("Go", button("Go", go));
    bot.chat("hello");
    // This message lands at exactly openChat.from.
    fake.say("Go", button("Go", go));
    await bot.clickChat(0, "Go");
    await expect(bot.sync()).resolves.toBeUndefined();
  });

  it("keeps the open chat when clicking an older message", async () => {
    fake.say("Go", button("Go", { action: "run_command", command: "/go" }));
    bot.chat("hello");
    await bot.clickChat(0, "Go");
    await expect(bot.sync()).rejects.toThrow('chat message "hello"');
  });

  it("only reports the other actions, and needs a clickable text", async () => {
    fake.say("wiki", button("wiki", { action: "open_url", url: "https://example.com" }));
    expect(await bot.clickChat(0, "wiki")).toEqual({
      action: "open_url",
      value: "https://example.com",
    });
    expect(fake.sent).toEqual([]);
    fake.say("plain");
    await expect(bot.clickChat(0, "plain", 50)).rejects.toThrow(/clickable text "plain"/);
  });
});

describe("formattedMessage", () => {
  it("names the look of each part, with what it takes from its parent", () => {
    fake.say("Hi you all!", {
      extra: [
        { "": "Hi " },
        { text: "you ", color: "red", bold: 1, extra: [{ text: "a", bold: 0 }, { text: "ll" }] },
        { text: "!", color: "#FF8800", bold: 0 },
      ],
    });
    fake.say("plain");
    expect(bot.formattedMessage(0)).toBe("{}Hi {red bold}you {red}a{red bold}ll{#ff8800}!");
    expect(bot.formattedMessage(1)).toBe("{}plain");
  });
});

describe("waiting for a state", () => {
  it("shows the last value when time is up", async () => {
    let n = 0;
    expect(
      await t.waitUntil(
        "three",
        () => ++n,
        (value) => value === 3,
      ),
    ).toBe(3);
    await expect(
      t.waitUntil(
        "less",
        () => ({ n }),
        (s) => s.n < 3,
        60,
      ),
    ).rejects.toThrow('timed out after 60ms waiting for less; last seen: {"n":3}');
  });

  it("reads how many entities the server finds", async () => {
    answer = "Test passed. Count: 12";
    expect(await t.entityCount("@e")).toBe(12);
    await expect(t.waitForNoEntity("@e", 30)).rejects.toThrow("last seen: 12");
    // As a newer server says it.
    answer = "System chat: Test passed. Count: 2";
    expect(await t.entityCount("@e")).toBe(2);
    answer = "System chat: Test failed";
    expect(await t.entityCount("@e")).toBe(0);
    answer = "Test failed";
    setTimeout(() => log.push("[02:00:01 INFO]: <Bot> Test passed"), 0);
    expect(await t.entityCount("@e")).toBe(0);
    answer = "execute if entity @e[type=nonsense]<--[HERE]";
    await expect(t.entityCount("@e[type=nonsense]")).rejects.toThrow(/bad selector/);
  });

  it("waits until the server has loaded every chunk of an area", async () => {
    // From chunk -1 to 1 one way, and a single one the other way.
    const chunks = ["-16 0 32", "0 0 32", "16 0 32"].map((at) => `execute if loaded ${at}`);
    answer = "an unexpected question";
    for (const late of chunks) {
      answers = Object.fromEntries(chunks.map((command) => [command, "Test passed"]));
      answers[late] = "Test failed";
      let loaded = false;
      const wait = t.waitForLoaded(20, 47, -1, 32).then(() => (loaded = true));
      await new Promise((r) => setTimeout(r, 200));
      expect(loaded).toBe(false);
      answers[late] = "Test passed";
      await wait;
    }
  });
});

describe("questions asked at the same time", () => {
  it("each gets its own answer, also after one that failed", async () => {
    answers = {
      "execute if entity @a": "Test passed. Count: 3",
      "execute if entity @bad": "execute if entity @bad<--[HERE]",
      "execute if entity @b": "Test failed",
    };
    const counts = ["@a", "@bad", "@b", "@a"].map((selector) => t.entityCount(selector));
    expect(
      (await Promise.allSettled(counts)).map((c) => (c.status === "fulfilled" ? c.value : "bad")),
    ).toEqual([3, "bad", 0, 3]);
  });
});

describe("console", () => {
  it("waits until the server has the bot's answer to a teleport", async () => {
    answers = { "minecraft:seed": "Seed: [1]" };
    fake._client.emit("position");
    let done = false;
    const command = t.console("tp Bot 0 0 0").then(() => (done = true));
    await new Promise((r) => setTimeout(r, 200));
    expect([done, fake.sent]).toEqual([false, ["ping_request"]]);
    fake.emit("forcedMove"); // the answer has left; the next ping follows it
    await command;
    expect(fake.sent).toEqual(["ping_request", "ping_request"]);
  });

  it("resolves when two ticks have passed and the bot is up to date", async () => {
    answers = { "minecraft:seed": "Seed: [-42]" };
    answer = "Set the time to 5";
    await t.console("time set 5");
    expect(log.map((line) => line.split(": ").slice(1).join(": "))).toEqual([
      "Set the time to 5",
      "Seed: [-42]",
      "Seed: [-42]",
    ]);
    expect(fake.sent).toEqual(["ping_request"]);
  });

  it("reads the answer of a newer server", async () => {
    answers = { "minecraft:seed": "System chat: Seed: [1]" };
    await t.console("time set 5");
    expect(log.filter((line) => line.includes("Seed"))).toHaveLength(2);
    expect(fake.sent).toEqual(["ping_request"]);
  });

  it("does not wait for a bot that is gone", async () => {
    answers = { "minecraft:seed": "Seed: [1]" };
    setTimeout(() => fake.emit("kicked", "Bye"), 0);
    await t.console("kick Bot");
    expect(fake.sent).toEqual([]);
  });

  it("does not take the answer to an earlier command for its own", async () => {
    answers = { "minecraft:seed": "Seed: [1]" };
    const order: string[] = [];
    await Promise.all(["a", "b", "c"].map((name) => t.console(name).then(() => order.push(name))));
    expect(order).toEqual(["a", "b", "c"]);
    expect(log.filter((line) => line.includes("Seed"))).toHaveLength(6);
  });
});

describe("release", () => {
  it("waits until the server has let go of every connection", async () => {
    await t.connect("Bot");
    const quits: number[] = [];
    for (const ms of [20, 60]) {
      setTimeout(() => {
        quits.push(ms);
        log.push("[02:00:01 INFO]: Bot lost connection: Disconnected");
      }, ms);
    }
    await t.release();
    expect(quits).toEqual([20, 60]);
    await t.release(); // nobody is left
    // The old lines do not count for the next suite.
    await t.connect("Bot");
    setTimeout(() => {
      quits.push(80);
      log.push("[02:00:01 INFO]: Bot lost connection: Disconnected");
    }, 20);
    await t.release();
    expect(quits).toEqual([20, 60, 80]);
  });
});

describe("a lost bot", () => {
  it("ends every wait at once with the reason", async () => {
    const waits = [
      bot.waitNew(0, "never"),
      bot.waitForMessage("never"),
      bot.expectNone(0, "never"),
      bot.clickChat(0, "never"),
      bot.expectInventoryItem("never"),
      bot.fishOnce(),
      t.waitUntil("never", () => false),
    ];
    fake.chat = () => {};
    fake.emit("kicked", { type: "compound", value: { text: { type: "string", value: "Bye" } } });
    fake.emit("end");
    for (const result of await Promise.allSettled(waits)) {
      expect(result).toMatchObject({
        status: "rejected",
        reason: { message: expect.stringContaining("bot was kicked: Bye") as string },
      });
    }
    expect(bot.lost()).toBe("bot was kicked: Bye");
  });

  it("can be what a test waits for, and does not end later waits", async () => {
    setTimeout(() => fake.emit("kicked", "Banned"), 5);
    expect(await t.waitUntil("a kick", () => bot.lost())).toBe("bot was kicked: Banned");
    let n = 0;
    expect(
      await t.waitUntil(
        "three",
        () => ++n,
        (value) => value === 3,
      ),
    ).toBe(3);
  });

  it("does not matter to the test that disconnected it", async () => {
    bot.disconnect();
    expect(bot.lost()).toBe("bot connection ended");
    expect(await t.waitUntil("a value", () => 1)).toBe(1);
  });
});
