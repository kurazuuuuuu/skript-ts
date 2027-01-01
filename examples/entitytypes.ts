import {
  asEntity,
  broadcast,
  command,
  contains,
  defineFn,
  deleteVar,
  equals,
  fmt,
  item,
  lastSpawnedEntity,
  listAdd,
  localList,
  localVar,
  location,
  onDamage,
  param,
  script,
  set,
  spawnEntity,
  typeOf,
  victim,
  when,
} from "../src/index.js";
import type { Script } from "../src/index.js";

// The type names of entities, the same in both runtimes. Skript has
// names of its own for some kinds: a trader llama's type is `llama`,
// that of TNT is `TNT`. spawnEntity takes either name.
//
//   /ettypes     spawn one of each such kind and say its type
//   /etsame      compare a kind that has two names with both
const SPAWNED = [
  "chest minecart",
  "command block minecart",
  "furnace minecart",
  "hopper minecart",
  "spawner minecart",
  "tnt minecart",
  "end crystal",
  "ender crystal",
  "experience bottle",
  "bottle of enchanting",
  "eye of ender",
  "ender eye",
  "large fireball",
  "leash hitch",
  "lingering potion",
  "splash potion",
  "thrown potion",
  "pufferfish",
  "puffer fish",
  "tnt",
  "trader llama",
  "llama",
  "zombie horse",
  "undead horse",
  "zombified piglin",
  "zombie pigman",
  "zombie",
];
const at = location(660, -58, 620);
const mob = localVar("mob");

// A comparison with item() means the kind only in a function or a
// damage or death event, so it is in one. The build warns about it:
// fmt(typeOf(mob)) compared with a text works everywhere.
const kindVar = localVar("kind");
const kinds = localList("kinds");
const compare = defineFn("etCompare", [param("mob", "entity")], null, [
  ...["undead horse", "zombie horse", "trader llama"].map((kind) =>
    when(equals(typeOf(mob), item(kind)), broadcast(`et type ${kind}`)),
  ),
  ...["zombie horse", "llama", "trader llama"].map((kind) =>
    when(equals(mob, item(kind)), broadcast(`et is ${kind}`)),
  ),
  // The same through a variable and a list.
  ...["zombie horse", "zombified piglin", "llama"].flatMap((kind) => [
    set(kindVar, item(kind)),
    deleteVar(kinds),
    listAdd(kinds, item(kind)),
    when(equals(typeOf(mob), kindVar), broadcast(fmt(`et kept ${kind}, which is `, kindVar))),
    when(contains(kinds, typeOf(mob)), broadcast(`et in the list with ${kind}`)),
  ]),
]);

export const entityTypesScript: Script = script(
  compare,
  command(
    "ettypes",
    null,
    SPAWNED.flatMap((name) => [
      spawnEntity(name, at),
      broadcast(fmt("et ", name, ": ", typeOf(lastSpawnedEntity()))),
    ]),
  ),
  command(
    "etsame",
    null,
    ["zombie horse", "trader llama"].flatMap((name) => [
      spawnEntity(name, at),
      set(mob, lastSpawnedEntity()),
      compare.stmt(asEntity(mob)),
    ]),
  ),
  onDamage([broadcast(fmt("ethurt llama ", typeOf(victim())))], { victim: "llama" }),
  onDamage([broadcast("ethurt trader llama")], { victim: "trader llama" }),
);
