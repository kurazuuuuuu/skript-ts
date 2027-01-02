import type { Expr, ItemExpr, Script } from "../src/index.js";
import {
  amountOf,
  argument,
  broadcast,
  cmdArg,
  command,
  customModelDataOf,
  equals,
  fmt,
  giveItem,
  ifElse,
  item,
  itemModelOf,
  localVar,
  loreOf,
  nameOf,
  num,
  player,
  script,
  set,
  setItemModel,
  str,
  typeOf,
  variable,
  withAmount,
  withItemModel,
  withLore,
  withName,
} from "../src/index.js";

// Items with a model of any resource pack, also one that skript-ts did
// not build (engine-only; the build emits only itemmodel.ir.json).
// The server does not know which models there are: a client without the
// pack shows the missing-model cube, and everything else works the same.
//
//   /immake         build a relic, keep it in a variable and hand it out
//   /imset <model>  change the model of the kept relic
//   /imclear        take the model away again
//   /imunset        the same, with a value that is not set
//   /imread         say what the kept relic is like
//   /imcases        models on other items and values

const relic = variable("itemmodelrelic");
const say = (what: string, it: Expr) =>
  broadcast(
    fmt(`${what}: `, amountOf(it), " ", typeOf(it), " model=", itemModelOf(it as ItemExpr)),
  );

export const itemModelScript: Script = script(
  command("immake", null, [
    set(
      relic,
      withAmount(
        withLore(
          withName(withItemModel(item("book"), str("demo:relic")), str("Relic")),
          str("Very old"),
        ),
        2,
      ),
    ),
    giveItem(player(), relic),
    broadcast("immake: done"),
  ]),
  command("imset", [cmdArg("text")], [setItemModel(relic, argument(1)), say("imset", relic)]),
  command("imclear", null, [setItemModel(relic, str("")), say("imclear", relic)]),
  command("imunset", null, [setItemModel(relic, localVar("unset")), say("imunset", relic)]),
  command("imread", null, [
    say("imread", relic),
    broadcast(fmt("imrest: name=", nameOf(relic), " lore=", loreOf(relic))),
  ]),
  command("imcases", null, [
    say("no namespace", withItemModel(item("stone"), str("relic"))),
    // The last model wins, and the order of the builders does not matter.
    say(
      "twice",
      withItemModel(withAmount(withItemModel(item("stone"), str("demo:a")), 3), str("demo:b")),
    ),
    say("emptied", withItemModel(withItemModel(item("stone"), str("demo:a")), str(""))),
    say("unset", withItemModel(withItemModel(item("stone"), str("demo:a")), localVar("unset"))),
    say("invalid", withItemModel(withItemModel(item("stone"), str("demo:a")), str("Not An Id"))),
    say("number", withItemModel(withItemModel(item("stone"), str("demo:a")), num(5))),
    broadcast(fmt("air: model=", itemModelOf(withItemModel(item("air"), str("demo:a"))))),
    // The item it is built on stays as it was.
    set(localVar("base"), withName(item("stick"), str("Wand"))),
    set(localVar("built"), withItemModel(localVar("base"), str("demo:wand"))),
    say("base", localVar("base")),
    say("built", localVar("built")),
    broadcast(
      fmt("built: name=", nameOf(localVar("built")), " cmd=", customModelDataOf(localVar("built"))),
    ),
    // Compared, the right side decides whether the model counts.
    ifElse(equals(localVar("built"), localVar("base")), [broadcast("model on the left: equal")]),
    ifElse(
      equals(localVar("base"), localVar("built")),
      [broadcast("model on the right: equal")],
      [broadcast("model on the right: different")],
    ),
    // A variable with the bare name of an item, and one without an item.
    set(localVar("bare"), item("stone")),
    setItemModel(localVar("bare"), str("demo:bare")),
    say("bare", localVar("bare")),
    set(localVar("number"), num(5)),
    setItemModel(localVar("number"), str("demo:number")),
    setItemModel(localVar("nothing"), str("demo:nothing")),
    broadcast(fmt("no item: ", localVar("number"), " ", localVar("nothing"))),
    broadcast("imcases: done"),
  ]),
);
