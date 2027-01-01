import { defineBehavior } from "../../src/behavior.js";

// Codes and tags in texts that the script did not write, and texts as they
// are counted and compared, in both runtimes (see examples/rawtexts.ts).
export default defineBehavior(async (t) => {
  const bot = await t.connect("RawBot");
  const expectSaid = async (line: string, want: string[]): Promise<void> => {
    const mark = bot.messages.length;
    bot.chat(line);
    const said = (): string[] =>
      bot.messages.slice(mark).flatMap((message, i) => {
        if (!message.startsWith("raw ")) return [];
        return [bot.formattedMessage(mark + i).replace(/^\{\}raw /, "")];
      });
    for (let i = 0; i < 100 && said().length < want.length; i++) await t.sleep(50);
    if (said().join("\n") !== want.join("\n")) {
      const wrong = said().map((got, i) => `${got === want[i] ? " " : "!"} ${got}`);
      throw new Error(`${line}: expected\n${want.join("\n")}\nbut it said\n${wrong.join("\n")}`);
    }
  };

  try {
    for (const typed of ["<red>hi", "&chi"]) {
      await expectSaid(`/rawshow ${typed}`, [
        "arg {red}hi end",
        "variable {red}hi end",
        "name {red}hi end",
        "colored {red}hi end",
        "uncolored hi end",
      ]);
    }
    // What is left after uncolored() has no color, however it was written.
    for (const typed of ["<<red>red>hi", "&&cchi"]) {
      const shown = typed.startsWith("&") ? "&{red}chi" : "<{red}red>hi";
      await expectSaid(`/rawshow ${typed}`, [
        `arg ${shown} end`,
        `variable ${shown} end`,
        `name ${shown} end`,
        `colored ${shown} end`,
        "uncolored hi end",
      ]);
    }
    await expectSaid("/rawshow \\<red>hi", [
      "arg <red>hi end",
      "variable <red>hi end",
      "name <red>hi end",
      "colored <red>hi end",
      "uncolored <red>hi end",
    ]);
    await expectSaid("/rawjoin red", [
      "joined {red}x",
      "escaped <red>x",
      "code edx",
      "line a\nb",
      "line <newline>red",
      "line a<newline>b",
    ]);
    await expectSaid("/rawjoin c", [
      "joined <c>x",
      "escaped <c>x",
      "code {red}x",
      "line a\nb",
      "line <newline>c",
      "line a<newline>b",
    ]);
    await expectSaid("/rawcount", [
      "length 8",
      "length of colored 5",
      "first {red}a end",
      "starts with <: yes",
      "contains red: yes",
      "equals the code: no",
      "colored equals the code: yes",
      "colored equals the tag: yes",
      "colored equals the plain text: no",
      "colored contains the code: yes",
      "name equals the code: yes",
      "name equals the plain text: no",
    ]);
    await expectSaid("raw &cx <red>y", [
      "chat: raw {red}x <red>y end",
      "chat colored: raw {red}x y end",
    ]);
  } finally {
    bot.disconnect();
  }
});
