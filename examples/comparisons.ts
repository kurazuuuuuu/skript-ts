import {
  add,
  blockAt,
  broadcast,
  command,
  contains,
  equals,
  fmt,
  greaterOrEqual,
  greaterThan,
  ifElse,
  item,
  lastSpawnedEntity,
  lessOrEqual,
  lessThan,
  listAdd,
  listRemove,
  listSize,
  localList,
  localVar,
  location,
  locationOf,
  notEquals,
  num,
  player,
  script,
  set,
  spawnEntity,
  str,
  toolOf,
  withAmount,
  withName,
} from "../src/index.js";
import type { CondLike, Script, Stmt } from "../src/index.js";

// The less obvious comparisons, the same in both runtimes. Measured on
// Skript 2.17.1. Every line says a comparison and whether it holds.
//
//   /cpitems (player)   items with an amount or a name, and what contains them
//   /cporder            >= and <= of things that are no numbers, and lists
//   /cpplaces (player)  a player as their name and as where they are
const says = (what: string, cond: CondLike): Stmt =>
  ifElse(cond, [broadcast(`cp ${what}: yes`)], [broadcast(`cp ${what}: no`)]);
const one = localVar("one");
const five = localVar("five");
const named = localVar("named");
const numbers = localList("numbers");
const threes = localList("threes");
const items = localList("items");

export default script(
  command("cpitems", null, [
    set(one, item("stone")),
    set(five, withAmount(item("stone"), 5)),
    set(named, withName(item("stone"), str("Rock"))),
    says("five is one", equals(five, one)),
    says("one is five", equals(one, five)),
    says("named is one", equals(named, one)),
    says("one is named", equals(one, named)),
    says("one contains five", contains(one, five)),
    says("five contains one", contains(five, one)),
    says("hand is air", equals(toolOf(player()), item("air"))),
    listAdd(items, five),
    says("(five) contains one", contains(items, one)),
    says("(five) contains five", contains(items, five)),
    says("(five) contains named", contains(items, named)),
    listRemove(items, one),
    broadcast(fmt("cp left without one: ", listSize(items))),
    says("player contains stone", contains(player(), one)),
    says("player contains five", contains(player(), five)),
    says("player contains dirt", contains(player(), item("dirt"))),
  ]),
  command("cporder", null, [
    // Skript refuses to order two texts that are written out.
    set(one, str("a")),
    says('"a" >= "A"', greaterOrEqual(one, str("A"))),
    says('"a" >= "b"', greaterOrEqual(one, str("b"))),
    says('"a" > "A"', greaterThan(one, str("A"))),
    set(one, num(0.1)),
    add(one, num(0.2)),
    says("0.1 + 0.2 is 0.3", equals(one, num(0.3))),
    says("0.1 + 0.2 > 0.3", greaterThan(one, num(0.3))),
    listAdd(numbers, num(3)),
    listAdd(numbers, num(1)),
    says("(3, 1) > 0", greaterThan(numbers, num(0))),
    says("(3, 1) > 2", greaterThan(numbers, num(2))),
    says("(3, 1) <= 3", lessOrEqual(numbers, num(3))),
    says("4 > (3, 1)", greaterThan(num(4), numbers)),
    says("(3, 1) is 3", equals(numbers, num(3))),
    says("(3, 1) is not 3", notEquals(numbers, num(3))),
    listAdd(threes, num(3)),
    listAdd(threes, num(3)),
    says("(3, 3) is 3", equals(threes, num(3))),
    says("(3, 1) is itself", equals(numbers, numbers)),
    says("(3, 1) >= (3, 3)", greaterOrEqual(numbers, threes)),
    says("(3, 1) < (nothing)", lessThan(numbers, localList("nothing"))),
    says("(3, 1) contains (3, 3)", contains(numbers, threes)),
    says("(3, 3) contains (3, 1)", contains(threes, numbers)),
  ]),
  command("cpplaces", null, [
    says("player is name", equals(player(), str("CompareBot"))),
    says("player is other name", equals(player(), str("Somebody"))),
    set(one, locationOf(player())),
    says("player is their place", equals(player(), one)),
    says("place is player", equals(one, player())),
    spawnEntity("cow", location(700.5, -60, 624.5)),
    set(five, lastSpawnedEntity()),
    set(one, locationOf(five)),
    says("cow is its place", equals(five, one)),
    listAdd(items, player()),
    says("(player) contains name", contains(items, str("CompareBot"))),
    says("(player) contains place", contains(items, locationOf(player()))),
    set(one, blockAt(location(700.5, -61, 624.5))),
    set(five, withAmount(item("grass block"), 5)),
    set(named, withAmount(item("grass block"), 1)),
    says("block is one item", equals(one, named)),
    says("one item is block", equals(named, one)),
    says("block is five items", equals(one, five)),
    says("five items are block", equals(five, one)),
    says("block is its place", equals(one, locationOf(one))),
  ]),
) satisfies Script;
