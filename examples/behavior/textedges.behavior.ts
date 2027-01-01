import { defineBehavior } from "../../src/behavior.js";

// Texts and numbers at their edges, in both runtimes (see
// examples/textedges.ts).
export default defineBehavior(async (t) => {
  const bot = await t.connect("TextBot");
  const expectSaid = async (command: string, want: string[]): Promise<void> => {
    const mark = bot.messages.length;
    bot.chat(command);
    const said = (): string[] =>
      bot.messages.slice(mark).flatMap((line) => /^te (.*)$/.exec(line)?.[1] ?? []);
    for (let i = 0; i < 100 && said().length < want.length; i++) await t.sleep(50);
    if (said().join("\n") !== want.join("\n")) {
      throw new Error(`expected\n${want.join("\n")}\nbut it said\n${said().join("\n")}`);
    }
  };

  try {
    await expectSaid("/tenot", [
      "hello not lo: yes",
      "hello not he at the end: yes",
      "nothing not he: yes",
      "nothing not he at the end: yes",
      "hello not nothing: yes",
      "five not 5: yes",
      "else nothing not he: yes",
      "loop over nothing",
      "greeting: x",
      "words a: yes",
      "words not a: yes",
      "words: apple avocado banana",
      "apple words: no",
      "size of a text: <none>",
      "size of five stones: 5",
    ]);
    await expectSaid("/tenumbers", [
      "written: 0.005",
      "in a variable: 0.01",
      "written 2.675: 2.675",
      "four: four",
      "four as a text: four",
      "two levels: two levels",
      "max: 3",
      "min: 1",
      "max with 7: 7",
      "min with nothing: 1",
      "random number: none",
      "random integer: none",
      "round: NaN",
      "last 2.5: bc",
      "last 0.5: <none>",
      "date: 1700000000",
    ]);
  } finally {
    bot.disconnect();
  }
});
