import {
  command,
  defineExtension,
  extExpression,
  fmt,
  item,
  player,
  script,
  send,
} from "../src/index.js";
import type { Script } from "../src/index.js";

// Engine only, against the test plugin's extension (engine/test-plugin/,
// namespace `testextitems`): what stack a handler's Call.item() gets
// when the script passes a bare item name. Kept out of vault.ts so
// that sample stays loadable with a real Vault alone.
//
//   /extitems   describe a bare item name and a bare `air`
const extItems = defineExtension({
  namespace: "testextitems",
  version: "1.0.0",
  expressions: {
    describeItem: extExpression({ args: { item: "item" }, returns: "text" }),
  },
});

export const extitemScript: Script = script(
  command("extitems", null, [
    send(player(), fmt("ext-bare=", extItems.describeItem({ item: item("stone pickaxe") }))),
    send(player(), fmt("ext-air=", extItems.describeItem({ item: item("air") }))),
  ]),
);
