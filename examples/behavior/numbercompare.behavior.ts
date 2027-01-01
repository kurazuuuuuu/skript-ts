import { defineBehavior } from "../../src/behavior.js";

// numbercompare.ts: when two numbers are equal, with the same answers
// under both runtimes (heard from the real Skript 2.17.1).
const EQUAL = "is, at most and at least";
const BELOW = "below and at most";
const ABOVE = "above and at least";
const CASES: readonly (readonly [string, string, string])[] = [
  ["0.30000000000000004", "0.3", `0.3 0.3, ${EQUAL}, times 0.09`],
  ["9e-11", "0", `0 0, ${EQUAL}, times 0`],
  ["1e-10", "0", `0 0, ${ABOVE}, times 0`],
  ["0", "1e-10", `0 0, ${BELOW}, times 0`],
  // The same distance for a large number, not one that grows with it.
  ["1000000.00001", "1000000", `1000000 1000000, ${ABOVE}, times 1000000000010`],
  // The negative zero: written with its sign, and equal to zero.
  ["-0.0", "0", `-0 0, ${EQUAL}, times -0`],
  ["0", "-1.5", `0 -1.5, ${ABOVE}, times -0`],
  ["0", "-1", `0 -1, ${ABOVE}, times 0`],
  ["-0.001", "0", `-0 0, ${BELOW}, times -0`],
];

export default defineBehavior(async (t) => {
  const bot = await t.connect("CompareBot");
  const ask = async (line: string, prefix: string): Promise<string> => {
    await t.sleep(600); // pace commands (Paper command-spam kick)
    const mark = bot.messages.length;
    const answer = (): string | undefined =>
      bot.messages.slice(mark).find((m) => m.startsWith(prefix));
    bot.chat(line);
    for (let i = 0; i < 80 && answer() === undefined; i++) await t.sleep(100);
    return answer() ?? "no answer";
  };
  try {
    await t.sleep(1000);
    const wrong: string[] = [];
    for (const [a, b, expected] of CASES) {
      const got = await ask(`/numcmp ${a} ${b}`, "numcmp: ");
      if (got !== `numcmp: ${expected}`) wrong.push(`${a} ${b}: ${got}, expected ${expected}`);
    }
    const dimes = await ask("/dimes", "dimes: ");
    if (dimes !== "dimes: enough with 1") wrong.push(dimes);
    const mark = bot.messages.length;
    await ask("/sums", "sums: done");
    const sums = bot.messages.slice(mark).filter((m) => m.startsWith("sums: "));
    const expected = [
      "sums: among them",
      "sums: left 1",
      "sums: sorted -1, -0, 0, -0 and 1",
      "sums: seen zero, negative and zero",
      "sums: done",
    ];
    if (sums.join("; ") !== expected.join("; ")) wrong.push(sums.join("; "));
    if (wrong.length > 0) throw new Error(wrong.join(" | "));
  } finally {
    bot.disconnect();
  }
});
