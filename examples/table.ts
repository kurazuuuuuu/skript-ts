import {
  broadcast,
  command,
  equals,
  fmt,
  ifElse,
  player,
  script,
  set,
  str,
  table,
  variable,
} from "../src/index.js";
import type { Script } from "../src/index.js";

// A build-time read-only table (feedback #8): the entries are
// fixed in code and stored once — under Skript in memory-only
// variables filled by one on-load trigger, in the engine in
// one map allocated at load — however often they are read.
// Keys match by the variable-index rules: case-insensitive,
// and a number and its numeric text are the same key (the
// "5" entry below reads back through the number 5 key and
// vice versa). A missing key reads as no value, or as the
// fallback when one is given. The typed handle decides the
// read type from the entries: numbers here, texts for the
// names table.
//
// /priceshow reads the tables back, including a miss with and
// without a fallback and a key coming from a variable.
const price = table("price", { bread: 5, apple: 3, "big mac": 12, "5": 50 });
const itemName = table("itemname", {
  "oak log": "Oak Log",
  stone: "Stone",
  flame: "&cFire Sword",
});
const shopOpen = table("shopopen", { weekdays: true, holidays: false });

export const tableScript: Script = script(
  price,
  itemName,
  shopOpen,
  command("priceshow", null, [
    set(variable("shop_item", player()), "Apple"),
    broadcast(
      fmt(
        "bread=",
        price.get("bread"),
        " upper=",
        price.get("BREAD"),
        " bigmac=",
        price.get("big mac"),
        " numkey=",
        price.get(5),
        " fromvar=",
        price.get(variable("shop_item", player())),
        " miss=",
        price.get("nope"),
        " def=",
        price.get("nope", 0),
        " name=",
        itemName.get("OAK LOG"),
        " open=",
        shopOpen.get("weekdays"),
        " closed=",
        shopOpen.get("holidays"),
      ),
    ),
    // Text entries are literals: their color codes parse at
    // load in both runtimes, so the stored text equals the
    // same literal typed out here.
    ifElse(equals(itemName.get("flame"), str("&cFire Sword")), [broadcast("colormatch=yes")]),
  ]),
);
