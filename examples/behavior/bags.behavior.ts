import { defineBehavior } from "../../src/behavior.js";

// bags.ts: what is inside bundles and shulker boxes, one in the other
// as well. Engine-only.
export default defineBehavior(async (t) => {
  if (t.mode !== "engine") return;
  const bot = await t.connect("BagBot");
  const NEWS = /^(diamonds:|inside:|three|less|bag\w+: done|stone with|emptycmp)/;
  const expect = async (command: string, ...want: readonly string[]): Promise<void> => {
    const mark = bot.messages.length;
    const got = (): string[] => bot.messages.slice(mark).filter((m) => NEWS.test(m));
    await t.sleep(600); // pace commands (Paper command-spam kick)
    bot.chat(`/${command}`);
    for (let i = 0; i < 80 && got().length < want.length; i++) await t.sleep(100);
    if (got().join(" | ") !== want.join(" | ")) {
      throw new Error(`/${command}: expected ${want.join(" | ")}, got ${got().join(" | ")}`);
    }
  };
  const hold = (slot: number, item: string): Promise<void> =>
    t.console(`item replace entity BagBot hotbar.${slot} with ${item}`);
  const stack = (id: string, count: number, more = ""): string =>
    `{id:"${id}",count:${count}${more}}`;
  const bundle = (...items: readonly string[]): string =>
    `bundle[bundle_contents=[${items.join(",")}]]`;
  const box = (...items: readonly string[]): string =>
    `shulker_box[container=[${items.map((item, i) => `{slot:${i * 2},item:${item}}`).join(",")}]]`;
  try {
    await t.console("clear BagBot");
    await hold(1, "diamond 2");
    await expect("bagcount", "diamonds: 2");
    await expect("baglist", "less than three diamonds");

    await hold(0, bundle(stack("diamond", 5), stack("stick", 3)));
    await expect("baglist", "inside: 5 diamond", "inside: 3 stick", "three diamonds");
    await expect("bagcount", "diamonds: 7");
    const inner = `,components:{bundle_contents:[${stack("diamond", 4)}]}`;
    await hold(2, box(stack("diamond", 10), stack("bundle", 1, inner)));
    await expect("bagcount", "diamonds: 21");

    // Only the diamonds go, out of the bundle and the box, but not out of the bundle in the box.
    await expect("bagtax", "bagtax: done");
    await expect("baglist", "inside: 3 stick", "less than three diamonds");
    await expect("bagcount", "diamonds: 6");
    await expect("bagempty", "bagempty: done");
    await expect("baglist", "less than three diamonds");

    // A box from the script. Stone holds nothing, so there is no such item.
    await t.console("clear BagBot");
    await expect("bagkit", "stone with contents: stone");
    await expect("baglist", "inside: 5 diamond", "inside: 1 stick", "three diamonds");
    await expect("bagfull", `inside: ${27 * 64} and ${30 * 64}`);
    await expect("bagemptycmp", "emptycmp-eq: no", "emptycmp-contains: no", "emptycmp-gt: no");
  } finally {
    bot.disconnect();
  }
});
