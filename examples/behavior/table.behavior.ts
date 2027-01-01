import { defineBehavior } from "../../src/behavior.js";

// table.ts (feedback #8): a build-time table reads the same
// in both runtimes — direct keys, a differently-cased key, a
// key with a space, a numeric key read through the number 5,
// a key coming from a variable, a miss with and without a
// fallback, and text / boolean tables beside the numbers.
export default defineBehavior(async (t) => {
  const bot = await t.connect("ShopBot");
  try {
    await t.sleep(1000); // let the join sequence settle
    bot.chat("/priceshow");
    await bot.waitForMessage(
      /bread=5 upper=5 bigmac=12 numkey=50 fromvar=3 miss=<none> def=0 name=Oak Log open=true closed=false/,
    );
    await bot.waitForMessage(/colormatch=yes/);
  } finally {
    bot.disconnect();
  }
});
