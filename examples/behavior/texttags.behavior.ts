import { defineBehavior } from "../../src/behavior.js";

// The tags that color and style a text, in both runtimes (see
// examples/texttags.ts).
export default defineBehavior(async (t) => {
  const bot = await t.connect("TagBot");
  const expectSaid = async (command: string, want: string[]): Promise<void> => {
    const mark = bot.messages.length;
    bot.chat(command);
    const said = (): string[] =>
      bot.messages.slice(mark).flatMap((line, i) => {
        if (!line.startsWith("tag ")) return [];
        return [bot.formattedMessage(mark + i).replace(/^\{\}tag \S+ /, "")];
      });
    for (let i = 0; i < 100 && said().length < want.length; i++) await t.sleep(50);
    if (said().join("\n") !== want.join("\n")) {
      const wrong = said().map((line, i) => `${line === want[i] ? " " : "!"} ${line}`);
      throw new Error(`expected\n${want.join("\n")}\nbut it said\n${wrong.join("\n")}`);
    }
  };

  try {
    await expectSaid("/tags", [
      "{#ff8800}a{}b",
      // With fewer digits it is the number, and not #ff8800.
      "{#000f80}a",
      "{#ff8800}a",
      "{#ff8800}a{}b",
      "{red}a{}b",
      "<c:orange>a",
      "{gold}a{}b",
      "{red}a{}b",
      "{blue}a",
      "<Light Blue>a",
      "{#835432}a",
      "{gray}a{}b",
      "{dark_aqua}a{aqua}b{green}c{light_purple}d{gray}e",
      "{red}a{#ff8800}b{red}c",
      // A color ends the styles around it.
      "{bold}a{red}b{bold}c",
      "{red}a{red bold}b{}c</bold>d",
      "{red}a",
      "{underlined}a{underlined obfuscated}b",
      "{bold}a{}b{bold}c",
      "{bold}a{}b{bold}c",
      "{red}a{}b",
      "a\nb\nc",
      "a",
      "<red>a",
      "<dark-red>a",
      "</red>a",
    ]);
    await expectSaid("/tagsvalues", ["{#ff8800}TagBot{}!", "{gold}a{}b", "ab"]);
  } finally {
    bot.disconnect();
  }
});
