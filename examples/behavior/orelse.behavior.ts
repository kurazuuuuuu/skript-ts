import { defineBehavior } from "../../src/behavior.js";

// orelse.ts (feedback #9): orElse reads the fallback only
// while the value has none, in both runtimes. The empty-text
// read shows a set-but-empty value stands; the bump/maybe
// reads show the value expression runs exactly once.
//
// One bot drives both commands; the waits match fresh
// messages only via the exact lines (each command prints a
// distinct shape, and /orshow's lines cannot appear again
// from /orbelow).
export default defineBehavior(async (t) => {
  const bot = await t.connect("ElseBot");
  try {
    await t.sleep(1000); // let the join sequence settle
    bot.chat("/orshow");
    await bot.waitForMessage(/coin=0 name=anon empty= ten=30 unsettimes=6 flag=true/);
    await bot.waitForMessage(/bump=1 bumps=1/);
    await bot.waitForMessage(/maybe=7 maybes=1/);
    bot.chat("/orbelow");
    await bot.waitForMessage(/coin=42/);
  } finally {
    bot.disconnect();
  }
});
