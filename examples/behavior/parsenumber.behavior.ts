import { defineBehavior } from "../../src/behavior.js";

// parsenumber.ts: which texts are numbers, with the same answers under
// both runtimes.
const NONE = "<none>";
const TEXTS: Readonly<Record<string, string>> = {
  "12": "12",
  "-3.5": "-3.5",
  "0012": "12",
  "12.50": "12.5",
  "-0": "0",
  "1e3": "1000",
  "1E+03": "1000",
  "1.5e3": "1500",
  "1_000_000": "1000000",
  "1_0.2_5": "10.25",
  "50%": "0.5",
  "-5%": "-0.05",
  "123456789012": "123456789012",
  "9007199254740993": "9007199254740992",
  "9223372036854775808": "9223372036854776000",
  "-1e19": "-10000000000000000000",
  "1.5e30": "1500000000000000000000000000000",
  "1e400": NONE,
  "1e3%": NONE,
  "+5": NONE,
  "5.": NONE,
  ".5": NONE,
  "1__0": NONE,
  "1_": NONE,
  "1,000": NONE,
  "5 ": NONE,
  " 5": NONE,
  "- 5": NONE,
  "0x10": NONE,
  "12d": NONE,
  "12abc": NONE,
  "5 apples": NONE,
  NaN: NONE,
  infinity: NONE,
  "５": NONE,
  "٣": NONE,
  "½": NONE,
};

export default defineBehavior(async (t) => {
  const bot = await t.connect("NumberBot");
  const answers = async (message: string, done: string): Promise<string[]> => {
    await t.sleep(600); // pace commands (Paper command-spam kick)
    const mark = bot.messages.length;
    const fresh = (): string[] => bot.messages.slice(mark);
    bot.chat(message);
    for (let i = 0; i < 80 && !fresh().some((m) => m.includes(done)); i++) await t.sleep(100);
    if (!fresh().some((m) => m.includes(done))) throw new Error(`no answer to ${message}`);
    return fresh().filter((m) => /^(pn|price)\b/.test(m));
  };
  const expect = (what: string, got: readonly string[], want: readonly string[]): void => {
    if (got.join("; ") !== want.join("; ")) {
      throw new Error(`${what}: expected ${want.join("; ")}, got ${got.join("; ")}`);
    }
  };
  try {
    const all = Object.entries(TEXTS);
    // A chat message has at most 256 characters.
    for (let i = 0; i < all.length; i += 12) {
      const part = all.slice(i, i + 12);
      const got = await answers(
        `/pnlist |${part.map(([text]) => text).join("|")}|x`,
        "pnlist: done",
      );
      expect("/pnlist", got, [
        `pn [] ${NONE}`,
        ...part.map(([text, number]) => `pn [${text}] ${number}`),
        `pn [x] ${NONE}`,
      ]);
    }
    expect("/pnuse 4", await answers("/pnuse 4", "pnuse: done"), [
      "pn: more than 3",
      "pn: 8, 4000",
    ]);
    expect("/pnuse 1e-3", await answers("/pnuse 1e-3", "pnuse: done"), ["pn: 0, 1"]);
    expect("/pnuse four", await answers("/pnuse four", "pnuse: done"), ["pn: 0, 0"]);

    // From the chat: the plain message is the number.
    expect("chat 21", await answers("21", "price:"), ["price: 42"]);
    const mark = bot.messages.length;
    bot.chat("21 coins");
    await t.sleep(1000);
    if (bot.messages.slice(mark).some((m) => m.startsWith("price:"))) {
      throw new Error('"21 coins" is not a number');
    }
  } finally {
    bot.disconnect();
  }
});
