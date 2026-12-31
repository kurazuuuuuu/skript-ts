import {
  locationOf,
  addToSlot,
  canHoldItem,
  dropItem,
  hasItem,
  removeItem,
  add,
  num,
  playSound,
  returnValue,
  variable,
  addEntityTag,
  amountOf,
  applyPotion,
  argument,
  asPlayer,
  blockAt,
  broadcast,
  clearCustomName,
  cmdArg,
  command,
  customNameOf,
  customNameVisible,
  defineFn,
  fmt,
  healthOf,
  ifElse,
  isOp,
  isSet,
  item,
  itemCountIn,
  lastSpawnedEntity,
  gameModeOf,
  localVar,
  location,
  nameOf,
  offHandToolOf,
  offsetLocation,
  openInventory,
  param,
  player,
  relativeBlock,
  script,
  send,
  set,
  setAi,
  setBlockAt,
  setCustomName,
  setEquipment,
  setSlot,
  slotItem,
  spawnEntity,
  str,
  teleport,
  textLength,
  toolOf,
  typeOf,
  uuidOf,
  withAmount,
  world,
  worldOf,
  xOf,
  yOf,
  zOf,
} from "../src/index.js";
import type { BlockExprInput, EntityExprInput, Script, Stmt } from "../src/index.js";

// Skript turns a value into the kind an expression needs: an entity, a
// block or an offline player into the place where it is, an entity or a
// block into its inventory. Measured on the real Skript 2.17.1, the same
// in the engine. Also what the names of things are.
//
//   /cvplace     an entity and a block where a location is expected
//   /cvitems     what an entity holds, and the inventory of a chest
//   /cvopen      (player) open that chest
//   /cvnames     names of entities, worlds and players
//   /cvplayer <player>   the same for a player, connected or not
const say = (...parts: Parameters<typeof fmt>): Stmt => broadcast(fmt("cv ", ...parts));
const zombie = localVar("zombie");
const cow = localVar("cow");
const chest = blockAt(location(626, -60, 620));

/** A zombie at (620, -60, 620) and an unnamed cow at (623, -60, 620). */
const makeMobs: Stmt[] = [
  spawnEntity("zombie", location(620, -60, 620)),
  set(zombie, lastSpawnedEntity()),
  spawnEntity("cow", location(623, -60, 620)),
  set(cow, lastSpawnedEntity()),
  setAi(zombie, false),
  setAi(cow, false),
  addEntityTag(zombie, "cv"),
  addEntityTag(cow, "cv"),
];
const place = (of: EntityExprInput | BlockExprInput) =>
  [xOf(of), " ", yOf(of), " ", zOf(of)] as const;
const nameState = (name: string, of: EntityExprInput): Stmt[] => [
  ifElse(isSet(customNameOf(of)), [say(name, " <", customNameOf(of), ">")], [say(name, " none")]),
  ifElse(customNameVisible(of), [say(name, " visible")], [say(name, " hidden")]),
];

const report = defineFn("cvReport", [param("who", "player")], null, [
  say("argument ", healthOf(localVar("who")), " ", gameModeOf(localVar("who"))),
]);

/** Its text counts how often it ran. */
const numbered = defineFn("cvNumbered", [], "text", [
  add(variable("cvcalls"), num(1)),
  returnValue(fmt("Mob ", variable("cvcalls"))),
]);

export const conversionsScript: Script = script(
  report,
  numbered,
  command("cvplace", null, [
    ...makeMobs,
    say("cow at ", ...place(cow)),
    set(localVar("chest"), chest),
    say("chest at ", ...place(localVar("chest"))),
    set(localVar("shifted"), offsetLocation(cow, 1, 0, 0)),
    say("shifted ", xOf(localVar("shifted"))),
    setBlockAt(cow, item("glass")),
    say("block ", typeOf(blockAt(cow)), ", above ", typeOf(relativeBlock(cow, "above"))),
    setBlockAt(cow, item("air")),
    teleport(zombie, cow),
    say("zombie to cow ", xOf(zombie)),
    teleport(zombie, chest),
    say("zombie to chest ", xOf(zombie), " in ", worldOf(zombie)),
    spawnEntity("cow", localVar("nowhere")),
    ifElse(isSet(lastSpawnedEntity()), [say("spawned")], [say("not spawned")]),
    playSound("block.note_block.bell", chest),
  ]),
  command("cvitems", null, [
    ...makeMobs,
    setEquipment(zombie, "mainhand", item("iron sword")),
    setEquipment(zombie, "offhand", item("shield")),
    say("hands ", toolOf(zombie), ", ", offHandToolOf(zombie)),
    applyPotion(zombie, "speed", { durationSeconds: 60 }),
    setBlockAt(chest, item("chest")),
    setSlot(chest, 3, withAmount(item("dirt"), 2)),
    set(localVar("slot"), slotItem(chest, 3)),
    say("chest ", localVar("slot"), ", ", itemCountIn(chest, item("dirt"))),
    say(
      "cow ",
      itemCountIn(cow, item("dirt")),
      ", nothing ",
      itemCountIn(localVar("nothing"), item("dirt")),
    ),
    set(localVar("chest"), chest),
    say("amount ", amountOf(localVar("chest")), ", item ", amountOf(item("diamond"))),
    set(localVar("air"), relativeBlock(chest, "above")),
    say("air ", amountOf(localVar("air"))),
  ]),
  // Run after /cvitems. The suite places a double chest at (630, -60, 623).
  command("cvchests", null, [
    addToSlot(chest, 3, item("dirt")),
    ifElse(hasItem(chest, withAmount(item("dirt"), 3)), [say("has 3")], [say("has less")]),
    ifElse(
      hasItem(blockAt(location(620, -60, 620)), item("dirt")),
      [say("has")],
      [say("has none")],
    ),
    ifElse(canHoldItem(chest, item("stone")), [say("holds")], [say("is full")]),
    set(localVar("chest"), chest),
    removeItem(localVar("chest"), item("dirt")),
    say("single ", itemCountIn(chest, item("dirt"))),
    set(localVar("double"), blockAt(location(630, -60, 623))),
    setSlot(blockAt(location(631, -60, 623)), 30, withAmount(item("dirt"), 5)),
    say("double ", itemCountIn(localVar("double"), item("dirt"))),
    dropItem(item("emerald"), relativeBlock(chest, "above")),
  ]),
  // Run after /cvitems, too: front and behind go by where the target looks.
  command("cvfront", null, [
    say("front ", ...place(relativeBlock(player(), "front"))),
    say("behind ", ...place(relativeBlock(locationOf(player()), "behind", 2))),
    set(localVar("chest"), chest),
    say("chest front ", ...place(relativeBlock(localVar("chest"), "front"))),
  ]),
  command("cvopen", null, [openInventory(player(), chest)]),
  command("cvnames", null, [
    ...makeMobs,
    setCustomName(zombie, str("Boss")),
    ...nameState("named", zombie),
    say("name ", nameOf(zombie)),
    setCustomName(zombie, str("")),
    ...nameState("empty", zombie),
    clearCustomName(zombie),
    ...nameState("cleared", zombie),
    set(variable("cvcalls"), num(0)),
    setCustomName(zombie, numbered()),
    say("numbered ", nameOf(zombie)),
    say("cow is ", nameOf(cow)),
    setCustomName(lastSpawnedEntity(), str("Bessie")),
    setCustomName(lastSpawnedEntity(), localVar("nothing")),
    ...nameState("no value", cow),
    set(localVar("uuid"), uuidOf(cow)),
    say("uuid ", textLength(localVar("uuid"))),
    set(localVar("world"), world("world")),
    say("world ", nameOf(localVar("world"))),
    say("player ", customNameOf(player())),
    setCustomName(player(), str("Nick")),
    say("player ", customNameOf(player()), ", account ", nameOf(player())),
    set(localVar("me"), player()),
    clearCustomName(localVar("me")),
    say("player ", customNameOf(player())),
    setCustomName(player(), nameOf(player())),
    say("player ", customNameOf(player())),
  ]),
  command(
    "cvplayer",
    [cmdArg("offlinePlayer")],
    [
      ...makeMobs,
      set(localVar("who"), argument(1)),
      say("place ", xOf(localVar("who")), " in ", worldOf(localVar("who"))),
      say(
        "health ",
        healthOf(localVar("who")),
        ", dirt ",
        itemCountIn(localVar("who"), item("dirt")),
      ),
      report.stmt(asPlayer(localVar("who"))),
      ifElse(isOp(localVar("who")), [say("op")], [say("no op")]),
      teleport(zombie, localVar("who")),
      say("zombie ", xOf(zombie)),
      setBlockAt(localVar("who"), item("glass")),
      say("block ", typeOf(blockAt(localVar("who")))),
      setBlockAt(localVar("who"), item("air")),
      send(localVar("who"), str("cv hello")),
      say("done"),
    ],
  ),
);
