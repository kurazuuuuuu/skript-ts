import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  add,
  addTo,
  addToInventory,
  addToSlot,
  addBossBarViewer,
  amountOf,
  and,
  argument,
  applyPotion,
  attacker,
  blockAt,
  bool,
  bossBar,
  bossBarProgressOf,
  bossBarTitleOf,
  bossBarCreatesFog,
  bossBarDarkensSky,
  bossBarKeyOf,
  bossBarPlaysBossMusic,
  bossBarStyleOf,
  createBossBarSection,
  deleteKeyedBossBar,
  eventBossBar,
  keyedBossBar,
  keyedBossBarOf,
  setBossBarFlag,
  setBossBarStyle,
  broadcast,
  call,
  callStmt,
  cancelEvent,
  canHoldItem,
  chance,
  charAt,
  chatMessage,
  chestInventory,
  clickedEntity,
  clickedClickType,
  clickedRawSlotIndex,
  clickedSlotIndex,
  clockTime,
  closeInventory,
  clearTitle,
  colored,
  cmdArg,
  command,
  contains,
  currentInventoryOf,
  damageAmount,
  damageCause,
  dateFromUnix,
  defineFn,
  defineFunction,
  deleteVar,
  differenceBetween,
  dividedBy,
  dropItem,
  emit,
  endsWith,
  equals,
  every,
  abs,
  ceil,
  eventBlock,
  eventCancelled,
  eventInventory,
  eventItem,
  eventPlayer,
  experienceOf,
  firstChars,
  floor,
  fishingApproachAngle,
  fishingBiteTime,
  fishingWaitTime,
  fmt,
  foodLevelOf,
  formatted,
  give,
  gameModeOf,
  gameModeType,
  giveItem,
  greaterOrEqual,
  greaterThan,
  freeSpaceFor,
  hasItem,
  hasPermission,
  heal,
  healthOf,
  ifElse,
  isEngineOnlyScript,
  toIr,
  isOp,
  isSet,
  item,
  itemCountIn,
  joinText,
  lastChars,
  lastSpawnedEntity,
  levelOf,
  lessOrEqual,
  lessThan,
  listAdd,
  listRemove,
  listSize,
  listVar,
  localHandle,
  localList,
  location,
  localVar,
  locationOf,
  loopIndex,
  loopList,
  loopPlayer,
  loopPlayers,
  loopRange,
  loopTimes,
  loopValue,
  loreOf,
  lowerCase,
  max,
  maxHealthOf,
  min,
  minus,
  nameOf,
  not,
  notEquals,
  now,
  num,
  offHandToolOf,
  onBedEnter,
  onBedLeave,
  onBlockBreak,
  onBlockPlace,
  onChat,
  onConsume,
  onCraft,
  onDamage,
  onDeath,
  onDrop,
  onFirstJoin,
  onFishCast,
  onInventoryClick,
  onInventoryDrag,
  draggedSlots,
  slotIndexOf,
  withEnchantment,
  enchantItem,
  enchantSlot,
  enchantmentLevelOf,
  enchantmentsOf,
  removeAllItems,
  removeFromInventory,
  removeItem,
  removeFromSlot,
  onInventoryClose,
  onJoin,
  onLeftClick,
  onPickup,
  onProjectileHit,
  onQuit,
  onRespawn,
  onRightClick,
  onSwapHand,
  onToggleSneak,
  onSmelt,
  onMove,
  onAreaEnter,
  onAreaLeave,
  defineArea,
  smeltedItem,
  setSmeltedItem,
  eventLocation,
  pastEventLocation,
  areaName,
  offsetLocation,
  openGui,
  openInventory,
  or,
  param,
  player,
  playerVar,
  playSound,
  plus,
  randomInteger,
  randomNumber,
  relativeBlock,
  remainder,
  remove,
  round,
  removeFrom,
  removeBossBarViewer,
  removePotion,
  replaceAllIn,
  replaceFirstIn,
  resetTitle,
  returnValue,
  script,
  saturationOf,
  send,
  sendActionBar,
  sendSubtitle,
  sendTitle,
  set,
  setBossBarColor,
  setBossBarProgress,
  setBossBarTitle,
  setBlockAt,
  setDamage,
  setExperience,
  setFishingApproachAngle,
  setFishingBiteTime,
  setFishingWaitTime,
  setFoodLevel,
  setGameMode,
  setHealth,
  setItemAmount,
  setItemLore,
  setItemName,
  setLevel,
  setMaxHealth,
  setSaturation,
  setSlot,
  setWorldTime,
  setWorldWeather,
  slotItem,
  sortedList,
  spawnEntity,
  splitText,
  sqrt,
  startsWith,
  stopIf,
  stopTrigger,
  str,
  substring,
  t,
  teleport,
  textLength,
  times,
  timespan,
  toolOf,
  typeOf,
  uncancelEvent,
  unixTimestamp,
  uncolored,
  unformatted,
  unless,
  upperCase,
  variable,
  victim,
  wait,
  waitFor,
  weatherType,
  when,
  world,
  worldOf,
  worldTime,
  worldWeather,
  xOf,
  yOf,
  zOf,
  whileLoop,
  withAmount,
  withLore,
  withName,
} from "../src/index.js";
import type { Expr } from "../src/index.js";
import { welcomeScript } from "../examples/welcome.js";
import { kitScript } from "../examples/kit.js";
import { chatLogScript } from "../examples/chatlog.js";
import { deathScript } from "../examples/death.js";
import { spawnScript } from "../examples/spawn.js";
import { logicScript } from "../examples/logic.js";
import { boolcondScript } from "../examples/boolcond.js";
import { mathScript } from "../examples/math.js";
import { listsScript } from "../examples/lists.js";
import { functionsScript } from "../examples/functions.js";
import { announceXp, fnHandlesScript, mmoXp, totalXp } from "../examples/fnhandles.js";
import { gameplayScript } from "../examples/gameplay.js";
import { textScript } from "../examples/text.js";
import { taggedScript } from "../examples/tagged.js";
import { events2Script } from "../examples/events2.js";
import { events3Script } from "../examples/events3.js";
import { events4Script } from "../examples/events4.js";
import { eventCtxScript } from "../examples/eventctx.js";
import { smeltScript } from "../examples/smelt.js";
import { moveScript } from "../examples/move.js";
import { areasScript } from "../examples/areas.js";
import { guiScript } from "../examples/gui.js";
import { gui2Script } from "../examples/gui2.js";
import { worldScript } from "../examples/world.js";
import { stateScript } from "../examples/state.js";
import { entityScript } from "../examples/entity.js";
import { commandsScript } from "../examples/commands.js";
import { cooldownScript } from "../examples/cooldown.js";
import { consoleCmdScript } from "../examples/consolecmd.js";
import { consoleHoldScript } from "../examples/consolehold.js";
import { displayScript } from "../examples/display.js";
import { bossbarScript } from "../examples/bossbar.js";
import { timespanScript } from "../examples/timespan.js";
import { timeScript } from "../examples/time.js";
import { uuidvarsScript } from "../examples/uuidvars.js";
import { uuidofScript } from "../examples/uuidof.js";
import { varhandlesScript } from "../examples/varhandles.js";
import { varindexScript } from "../examples/varindex.js";
import { priorityScript } from "../examples/priority.js";
import { randomScript } from "../examples/random.js";
import { inventoryScript } from "../examples/inventory.js";
import { giveoverflowScript } from "../examples/giveoverflow.js";
import { literalsScript } from "../examples/literals.js";
import { issetScript } from "../examples/isset.js";
import { varrestartScript } from "../examples/varrestart.js";
import { sortedScript } from "../examples/sorted.js";
import { loadorder1Script } from "../examples/loadorder1.js";
import { loadorder2Script } from "../examples/loadorder2.js";
import { invspaceScript } from "../examples/invspace.js";

function fixture(name: string): string {
  return readFileSync(fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url)), "utf8");
}

describe("whole sample programs (golden fixtures)", () => {
  it("welcome", () => {
    expect(emit(welcomeScript)).toBe(fixture("welcome.sk"));
  });
  it("kit", () => {
    expect(emit(kitScript)).toBe(fixture("kit.sk"));
  });
  it("chatlog", () => {
    expect(emit(chatLogScript)).toBe(fixture("chatlog.sk"));
  });
  it("death", () => {
    expect(emit(deathScript)).toBe(fixture("death.sk"));
  });
  it("spawn", () => {
    expect(emit(spawnScript)).toBe(fixture("spawn.sk"));
  });
  it("logic", () => {
    expect(emit(logicScript)).toBe(fixture("logic.sk"));
  });
  it("boolcond", () => {
    expect(emit(boolcondScript)).toBe(fixture("boolcond.sk"));
  });
  it("math", () => {
    expect(emit(mathScript)).toBe(fixture("math.sk"));
  });
  it("lists", () => {
    expect(emit(listsScript)).toBe(fixture("lists.sk"));
  });
  it("functions", () => {
    expect(emit(functionsScript)).toBe(fixture("functions.sk"));
  });
  it("gameplay", () => {
    expect(emit(gameplayScript)).toBe(fixture("gameplay.sk"));
  });
  it("text", () => {
    expect(emit(textScript)).toBe(fixture("text.sk"));
  });
  it("tagged", () => {
    expect(emit(taggedScript)).toBe(fixture("tagged.sk"));
  });
  it("events2", () => {
    expect(emit(events2Script)).toBe(fixture("events2.sk"));
  });
  it("events3", () => {
    expect(emit(events3Script)).toBe(fixture("events3.sk"));
  });
  it("events4", () => {
    expect(emit(events4Script)).toBe(fixture("events4.sk"));
  });
  it("eventctx", () => {
    expect(emit(eventCtxScript)).toBe(fixture("eventctx.sk"));
  });
  it("smelt", () => {
    expect(emit(smeltScript)).toBe(fixture("smelt.sk"));
  });
  it("move", () => {
    expect(emit(moveScript)).toBe(fixture("move.sk"));
  });
  it("timespan", () => {
    expect(emit(timespanScript)).toBe(fixture("timespan.sk"));
  });
  it("time", () => {
    expect(emit(timeScript)).toBe(fixture("time.sk"));
  });
  it("priority", () => {
    expect(emit(priorityScript)).toBe(fixture("priority.sk"));
  });
  it("gui", () => {
    expect(emit(guiScript)).toBe(fixture("gui.sk"));
  });
  it("world", () => {
    expect(emit(worldScript)).toBe(fixture("world.sk"));
  });
  it("state", () => {
    expect(emit(stateScript)).toBe(fixture("state.sk"));
  });
  it("entity", () => {
    expect(emit(entityScript)).toBe(fixture("entity.sk"));
  });
  it("commands", () => {
    expect(emit(commandsScript)).toBe(fixture("commands.sk"));
  });
  it("cooldown", () => {
    expect(emit(cooldownScript)).toBe(fixture("cooldown.sk"));
  });
  it("consolecmd", () => {
    expect(emit(consoleCmdScript)).toBe(fixture("consolecmd.sk"));
  });

  it("consolehold", () => {
    expect(emit(consoleHoldScript)).toBe(fixture("consolehold.sk"));
  });
  it("display", () => {
    expect(emit(displayScript)).toBe(fixture("display.sk"));
  });
  it("uuidvars", () => {
    expect(emit(uuidvarsScript)).toBe(fixture("uuidvars.sk"));
  });
  it("uuidof", () => {
    expect(emit(uuidofScript)).toBe(fixture("uuidof.sk"));
  });
  it("varhandles", () => {
    expect(emit(varhandlesScript)).toBe(fixture("varhandles.sk"));
  });
  it("varindex", () => {
    expect(emit(varindexScript)).toBe(fixture("varindex.sk"));
  });
  it("random", () => {
    expect(emit(randomScript)).toBe(fixture("random.sk"));
  });
  it("inventory", () => {
    expect(emit(inventoryScript)).toBe(fixture("inventory.sk"));
  });
  it("giveoverflow", () => {
    expect(emit(giveoverflowScript)).toBe(fixture("giveoverflow.sk"));
  });
  it("literals", () => {
    expect(emit(literalsScript)).toBe(fixture("literals.sk"));
  });
  it("isset", () => {
    expect(emit(issetScript)).toBe(fixture("isset.sk"));
  });
  it("varrestart", () => {
    expect(emit(varrestartScript)).toBe(fixture("varrestart.sk"));
  });
  it("sorted", () => {
    expect(emit(sortedScript)).toBe(fixture("sorted.sk"));
  });
  it("loadorder1", () => {
    expect(emit(loadorder1Script)).toBe(fixture("loadorder1.sk"));
  });
  it("loadorder2", () => {
    expect(emit(loadorder2Script)).toBe(fixture("loadorder2.sk"));
  });
});

describe("sortedList expression (feedback C5)", () => {
  it("the sample is core language, not engine-only", () => {
    expect(isEngineOnlyScript(sortedScript)).toBe(false);
  });
  it("emits `sorted <list>` for every list-valued operand shape", () => {
    expect(emit(script(onJoin([set(listVar("s"), sortedList(listVar("l")))])))).toBe(
      "on join:\n    set {s::*} to sorted {l::*}\n",
    );
    expect(emit(script(onJoin([set(localList("s"), sortedList(localList("l")))])))).toBe(
      "on join:\n    set {_s::*} to sorted {_l::*}\n",
    );
    expect(
      emit(script(onJoin([set(localList("s"), sortedList(splitText(str("b,a"), str(","))))]))),
    ).toBe('on join:\n    set {_s::*} to sorted split "b,a" at ","\n');
    expect(emit(script(onJoin([set(localList("s"), sortedList(call("shuffled")))])))).toBe(
      "on join:\n    set {_s::*} to sorted shuffled()\n",
    );
  });
  it("emits %-wrapped inside a string", () => {
    expect(emit(script(onJoin([broadcast(fmt("s=", sortedList(listVar("l"))))])))).toBe(
      'on join:\n    broadcast "s=%sorted {l::*}%"\n',
    );
  });
});

describe("literal auto-conversion (feedback E1)", () => {
  it("literals emit byte-identically to the explicitly wrapped forms", () => {
    const literalForm = emit(
      script(
        onJoin([
          set(variable("a"), plus(variable("x"), 1)),
          set(variable("b"), "hello"),
          set(variable("c"), true),
          ifElse(equals(variable("c"), true), [broadcast("yes")]),
          ifElse(contains(variable("b"), "ell"), [send(player(), "hi")]),
          set(variable("d"), call("f", 1, "x", false)),
        ]),
      ),
    );
    const wrappedForm = emit(
      script(
        onJoin([
          set(variable("a"), plus(variable("x"), num(1))),
          set(variable("b"), str("hello")),
          set(variable("c"), bool(true)),
          ifElse(equals(variable("c"), bool(true)), [broadcast(str("yes"))]),
          ifElse(contains(variable("b"), str("ell")), [send(player(), str("hi"))]),
          set(variable("d"), call("f", num(1), str("x"), bool(false))),
        ]),
      ),
    );
    expect(literalForm).toBe(wrappedForm);
  });
  it("a literal param default emits like the wrapped default", () => {
    expect(
      emit(
        script(
          defineFunction("g", [param("a", "number", 7), param("b", "text", "x")], "number", [
            returnValue(1),
          ]),
        ),
      ),
    ).toBe('function g(a: number = 7, b: text = "x") :: number:\n    return 1\n');
  });
});

describe("typed variable handles (feedback E6 / E7)", () => {
  it("playerVar builds the same nodes as variable(name, player)", () => {
    const balance = playerVar("balance");
    expect(balance.of(player())).toEqual(variable("balance", player()));
    expect(
      emit(
        script(
          onJoin([
            balance.set(player(), 100),
            balance.add(player(), num(5)),
            balance.remove(player(), "3"),
            balance.delete(player()),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        "    set {balance::%player%} to 100\n" +
        "    add 5 to {balance::%player%}\n" +
        '    remove "3" from {balance::%player%}\n' +
        "    delete {balance::%player%}\n",
    );
  });
  it("playerVar normalizes string / number / boolean literals and passes Expr through", () => {
    const flag = playerVar("flag");
    expect(
      emit(
        script(
          onJoin([
            flag.set(player(), true),
            flag.set(player(), "on"),
            flag.set(player(), variable("other", player())),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        "    set {flag::%player%} to true\n" +
        '    set {flag::%player%} to "on"\n' +
        "    set {flag::%player%} to {other::%player%}\n",
    );
  });
  it("localHandle builds the same nodes as localVar(name)", () => {
    const total = localHandle("total");
    expect(total.get()).toEqual(localVar("total"));
    expect(
      emit(
        script(
          onJoin([
            total.set(1),
            total.add(2),
            total.remove(num(1)),
            total.delete(),
            send(player(), fmt("total=", total.get())),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        "    set {_total} to 1\n" +
        "    add 2 to {_total}\n" +
        "    remove 1 from {_total}\n" +
        "    delete {_total}\n" +
        '    send "total=%{_total}%" to player\n',
    );
  });
  it("handles reject empty names at construction", () => {
    expect(() => playerVar("")).toThrow(RangeError);
    expect(() => playerVar("  ")).toThrow(RangeError);
    expect(() => localHandle("")).toThrow(RangeError);
    expect(() => localHandle("  ")).toThrow(RangeError);
  });
});

describe("multi-level variable indices (ext-varindex)", () => {
  it("legacy shapes stay byte-identical: no index and single index keep the old AST/IR", () => {
    expect(variable("x")).toEqual({ kind: "variable", name: "x" });
    expect(variable("x", player())).toEqual({ kind: "variable", name: "x", index: player() });
    expect(localVar("x")).toEqual({ kind: "localVariable", name: "x" });
    expect(localVar("x", num(1))).toEqual({ kind: "localVariable", name: "x", index: num(1) });
  });
  it("variable(name, a, b) emits {name::%a%::%b%} and carries indices only in the multi case", () => {
    expect(variable("xp", player(), str("mining"))).toEqual({
      kind: "variable",
      name: "xp",
      indices: [player(), str("mining")],
    });
    expect(emit(script(onJoin([set(variable("xp", player(), str("mining")), num(3))])))).toBe(
      'on join:\n    set {xp::%player%::%"mining"%} to 3\n',
    );
    expect(emit(script(onJoin([set(localVar("xp", str("a"), num(2)), num(1))])))).toBe(
      'on join:\n    set {_xp::%"a"%::%2%} to 1\n',
    );
  });
  it("playerVar with extra indices builds the same nodes as variable(name, player, ...)", () => {
    const xp = playerVar("xp");
    expect(xp.of(player(), str("mining"))).toEqual(variable("xp", player(), str("mining")));
    expect(
      emit(
        script(
          onJoin([
            xp.set(player(), str("mining"), 100),
            xp.add(player(), str("mining"), num(5)),
            xp.delete(player(), str("mining")),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        '    set {xp::%player%::%"mining"%} to 100\n' +
        '    add 5 to {xp::%player%::%"mining"%}\n' +
        '    delete {xp::%player%::%"mining"%}\n',
    );
  });
  it("localHandle with indices builds the same nodes as localVar(name, ...)", () => {
    const scratch = localHandle("scratch");
    expect(scratch.get(str("a"), str("b"))).toEqual(localVar("scratch", str("a"), str("b")));
    expect(
      emit(
        script(
          onJoin([
            scratch.set(str("a"), str("b"), 7),
            scratch.delete(str("a"), str("b")),
            send(player(), fmt("s=", scratch.get(str("a"), str("b")))),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        '    set {_scratch::%"a"%::%"b"%} to 7\n' +
        '    delete {_scratch::%"a"%::%"b"%}\n' +
        '    send "s=%{_scratch::%"a"%::%"b"%}%" to player\n',
    );
  });
});

describe("isSet condition (feedback T3 / C4)", () => {
  const y = [broadcast(str("y"))];
  const n = [broadcast(str("n"))];
  it("the sample is core language, not engine-only", () => {
    expect(isEngineOnlyScript(issetScript)).toBe(false);
  });
  it("emits `is set` for locals, globals and function-call results", () => {
    expect(emit(script(onJoin([ifElse(isSet(localVar("v")), y)])))).toBe(
      'on join:\n    if {_v} is set:\n        broadcast "y"\n',
    );
    expect(emit(script(onJoin([ifElse(isSet(variable("v")), y)])))).toBe(
      'on join:\n    if {v} is set:\n        broadcast "y"\n',
    );
    expect(emit(script(onJoin([ifElse(isSet(call("maybe", str("yes"))), y)])))).toBe(
      'on join:\n    if maybe("yes") is set:\n        broadcast "y"\n',
    );
  });
  it("not(isSet(...)) without an else uses the native `is not set` form", () => {
    expect(emit(script(onJoin([ifElse(not(isSet(localVar("v"))), y)])))).toBe(
      'on join:\n    if {_v} is not set:\n        broadcast "y"\n',
    );
  });
  it("not(isSet(...)) with an else swaps the branches", () => {
    expect(emit(script(onJoin([ifElse(not(isSet(variable("v"))), y, n)])))).toBe(
      'on join:\n    if {v} is set:\n        broadcast "n"\n    else:\n        broadcast "y"\n',
    );
  });
  it("heads a while loop, in positive and negated form", () => {
    expect(emit(script(onJoin([whileLoop(isSet(localVar("v")), y)])))).toBe(
      'on join:\n    while {_v} is set:\n        broadcast "y"\n',
    );
    expect(emit(script(onJoin([whileLoop(not(isSet(localVar("v"))), y)])))).toBe(
      'on join:\n    while {_v} is not set:\n        broadcast "y"\n',
    );
  });
});

describe("randomness (phase 28)", () => {
  const y = [broadcast(str("y"))];
  const n = [broadcast(str("n"))];
  it("the sample is core language, not engine-only", () => {
    expect(isEngineOnlyScript(randomScript)).toBe(false);
  });
  it("draws emit in value position and inside strings", () => {
    expect(emit(script(onJoin([set(variable("v"), randomInteger(num(1), num(6)))])))).toBe(
      "on join:\n    set {v} to random integer between 1 and 6\n",
    );
    expect(
      emit(script(onJoin([set(variable("v"), randomNumber(variable("lo"), variable("hi")))]))),
    ).toBe("on join:\n    set {v} to random number between {lo} and {hi}\n");
    expect(emit(script(onJoin([broadcast(fmt("roll ", randomInteger(num(1), num(6))))])))).toBe(
      'on join:\n    broadcast "roll %random integer between 1 and 6%"\n',
    );
  });
  it("chance emits the fraction as a plain number", () => {
    expect(emit(script(onJoin([ifElse(chance(num(0.5)), y)])))).toBe(
      'on join:\n    if chance of 0.5:\n        broadcast "y"\n',
    );
    expect(emit(script(onJoin([ifElse(chance(variable("p")), y)])))).toBe(
      'on join:\n    if chance of {p}:\n        broadcast "y"\n',
    );
  });
  it("not(chance) with an else swaps the branches", () => {
    expect(emit(script(onJoin([ifElse(not(chance(num(0.5))), y, n)])))).toBe(
      'on join:\n    if chance of 0.5:\n        broadcast "n"\n    else:\n        broadcast "y"\n',
    );
  });
  it("not(chance) without an else has no .sk form and throws", () => {
    expect(() => emit(script(onJoin([ifElse(not(chance(num(0.5))), y)])))).toThrow(
      /no negated \.sk form/,
    );
  });
  it("chance heads a while loop; its negation is rejected", () => {
    expect(emit(script(onJoin([whileLoop(chance(num(0.5)), [broadcast(str("tick"))])])))).toBe(
      'on join:\n    while chance of 0.5:\n        broadcast "tick"\n',
    );
    expect(() => whileLoop(not(chance(num(0.5))), [])).toThrow(RangeError);
  });
});

describe("gameplay events (phase 14)", () => {
  const body = [broadcast(str("x"))];
  it("event headers", () => {
    expect(emit(script(onBlockBreak(body)))).toBe('on block break:\n    broadcast "x"\n');
    expect(emit(script(onBlockPlace(body)))).toBe('on block place:\n    broadcast "x"\n');
    expect(emit(script(onRightClick(body)))).toBe('on right click:\n    broadcast "x"\n');
    expect(emit(script(onLeftClick(body)))).toBe('on left click:\n    broadcast "x"\n');
    expect(emit(script(onDamage(body)))).toBe('on damage:\n    broadcast "x"\n');
  });
  it("event values in value position", () => {
    expect(
      emit(
        script(
          onDamage([
            set(variable("a"), eventBlock()),
            set(variable("b"), eventItem()),
            set(variable("c"), attacker()),
            set(variable("d"), damageAmount()),
            set(variable("e"), damageCause()),
            set(variable("f"), typeOf(eventBlock())),
            set(variable("g"), locationOf(eventBlock())),
          ]),
        ),
      ),
    ).toBe(
      "on damage:\n" +
        "    set {a} to event-block\n" +
        "    set {b} to event-item\n" +
        "    set {c} to attacker\n" +
        "    set {d} to damage\n" +
        "    set {e} to damage cause\n" +
        "    set {f} to type of event-block\n" +
        "    set {g} to location of event-block\n",
    );
  });
  it("event values interpolated in a format string", () => {
    expect(
      emit(
        script(
          onBlockBreak([
            broadcast(
              fmt(eventBlock(), "/", eventItem(), "/", typeOf(eventItem()), "/", damageCause()),
            ),
          ]),
        ),
      ),
    ).toBe(
      'on block break:\n    broadcast "%event-block%/%event-item%/%type of event-item%/%damage cause%"\n',
    );
  });
  it("type-of parenthesizes an arithmetic operand", () => {
    expect(emit(script(onDamage([set(variable("t"), typeOf(plus(num(1), num(2))))])))).toBe(
      "on damage:\n    set {t} to type of ((1 + 2))\n",
    );
  });
  it("the player's tool in value position and interpolated", () => {
    expect(
      emit(
        script(
          onBlockBreak([
            set(variable("t"), toolOf(player())),
            broadcast(fmt("tool: ", toolOf(player()))),
          ]),
        ),
      ),
    ).toBe(
      "on block break:\n" +
        "    set {t} to tool of player\n" +
        '    broadcast "tool: %tool of player%"\n',
    );
  });
  it("the player's off-hand tool in value position and interpolated", () => {
    expect(
      emit(
        script(
          onBlockBreak([
            set(variable("t"), offHandToolOf(player())),
            broadcast(fmt("offhand: ", offHandToolOf(player()))),
          ]),
        ),
      ),
    ).toBe(
      "on block break:\n" +
        "    set {t} to offhand tool of player\n" +
        '    broadcast "offhand: %offhand tool of player%"\n',
    );
  });
  it("cancel, uncancel and set damage statements", () => {
    expect(
      emit(
        script(
          onDamage([cancelEvent(), uncancelEvent(), setDamage(dividedBy(damageAmount(), num(2)))]),
        ),
      ),
    ).toBe("on damage:\n    cancel event\n    uncancel event\n    set damage to (damage / 2)\n");
  });
  it("block, item and entity function parameter types", () => {
    expect(
      emit(
        script(
          defineFunction(
            "lbl",
            [param("b", "block"), param("i", "item"), param("e", "entity")],
            "object",
            [returnValue(typeOf(localVar("b")))],
          ),
        ),
      ),
    ).toBe("function lbl(b: block, i: item, e: entity) :: object:\n    return type of {_b}\n");
    expect(() => param("x", "itemtype" as never)).toThrow(RangeError);
  });
  it("gameplay constructs are core language, not engine-only", () => {
    expect(isEngineOnlyScript(gameplayScript)).toBe(false);
    expect(
      isEngineOnlyScript(
        script(
          onDamage([cancelEvent(), setDamage(damageAmount())]),
          onBlockBreak([broadcast(fmt(typeOf(eventBlock()), " ", damageCause()))]),
        ),
      ),
    ).toBe(false);
  });
});

describe("event filters and more events (phase 16)", () => {
  const body = [broadcast(str("x"))];
  it("filtered block headers", () => {
    expect(emit(script(onBlockBreak(body, { block: "stone" })))).toBe(
      'on block break of stone:\n    broadcast "x"\n',
    );
    expect(emit(script(onBlockBreak(body, { block: ["stone", "dirt"] })))).toBe(
      'on block break of stone or dirt:\n    broadcast "x"\n',
    );
    expect(emit(script(onBlockPlace(body, { block: ["stone", "dirt", "gravel"] })))).toBe(
      'on block place of stone, dirt or gravel:\n    broadcast "x"\n',
    );
  });
  it("filtered damage headers: victim, attacker, or both", () => {
    expect(emit(script(onDamage(body, { victim: "player" })))).toBe(
      'on damage of player:\n    broadcast "x"\n',
    );
    expect(emit(script(onDamage(body, { attacker: "zombie" })))).toBe(
      'on damage by zombie:\n    broadcast "x"\n',
    );
    expect(
      emit(script(onDamage(body, { victim: "player", attacker: ["zombie", "skeleton"] }))),
    ).toBe('on damage of player by zombie or skeleton:\n    broadcast "x"\n');
  });
  it("filtered click headers: block, entity and held item slots", () => {
    expect(emit(script(onRightClick(body, { block: "stone" })))).toBe(
      'on right click on stone:\n    broadcast "x"\n',
    );
    expect(emit(script(onRightClick(body, { entity: "villager" })))).toBe(
      'on right click on villager:\n    broadcast "x"\n',
    );
    expect(emit(script(onRightClick(body, { block: "stone", item: "stick" })))).toBe(
      'on right click on stone with stick:\n    broadcast "x"\n',
    );
    expect(emit(script(onLeftClick(body, { item: "stick" })))).toBe(
      'on left click with stick:\n    broadcast "x"\n',
    );
  });
  it("pickup, drop, respawn and bed headers", () => {
    expect(emit(script(onPickup(body)))).toBe('on pick up:\n    broadcast "x"\n');
    expect(emit(script(onPickup(body, { item: "wheat" })))).toBe(
      'on pick up of wheat:\n    broadcast "x"\n',
    );
    expect(emit(script(onDrop(body)))).toBe('on drop:\n    broadcast "x"\n');
    expect(emit(script(onDrop(body, { item: ["egg", "compass"] })))).toBe(
      'on drop of egg or compass:\n    broadcast "x"\n',
    );
    expect(emit(script(onRespawn(body)))).toBe('on respawn:\n    broadcast "x"\n');
    expect(emit(script(onBedEnter(body)))).toBe('on bed enter:\n    broadcast "x"\n');
    expect(emit(script(onBedLeave(body)))).toBe('on bed leave:\n    broadcast "x"\n');
  });
  it("clicked entity in value and string positions", () => {
    expect(
      emit(
        script(
          onRightClick([
            set(variable("c"), clickedEntity()),
            broadcast(fmt("clicked ", clickedEntity(), " / ", typeOf(clickedEntity()))),
          ]),
        ),
      ),
    ).toBe(
      "on right click:\n" +
        "    set {c} to clicked entity\n" +
        '    broadcast "clicked %clicked entity% / %type of clicked entity%"\n',
    );
  });
  it("filter validation", () => {
    expect(() => onBlockBreak(body, { block: [] })).toThrow(RangeError);
    expect(() => onBlockBreak(body, { block: "  " })).toThrow(RangeError);
    expect(() => onDamage(body, { victim: ["player", ""] })).toThrow(RangeError);
    expect(() => onRightClick(body, { block: "stone", entity: "zombie" })).toThrow(RangeError);
    expect(() => onPickup(body, { block: "stone" } as unknown as { item: string })).toThrow(
      RangeError,
    );
    // An empty options object is the unfiltered event.
    expect(emit(script(onBlockBreak(body, {})))).toBe('on block break:\n    broadcast "x"\n');
  });
  it("the new constructs are core language, not engine-only", () => {
    expect(isEngineOnlyScript(events2Script)).toBe(false);
    expect(
      isEngineOnlyScript(
        script(
          onDamage([broadcast(fmt(clickedEntity()))], {
            victim: "player",
            attacker: "zombie",
          }),
          onPickup([cancelEvent()], { item: "wheat" }),
          onBedEnter([broadcast(str("z"))]),
        ),
      ),
    ).toBe(false);
  });
});

describe("custom functions (phase 13)", () => {
  it("definition with a return type and a default", () => {
    expect(
      emit(
        script(
          defineFunction("f", [param("a", "number"), param("b", "text", str("x"))], "text", [
            returnValue(localVar("b")),
          ]),
        ),
      ),
    ).toBe('function f(a: number, b: text = "x") :: text:\n    return {_b}\n');
  });
  it("void definition without parameters", () => {
    expect(emit(script(defineFunction("g", [], null, [broadcast(str("y"))])))).toBe(
      'function g():\n    broadcast "y"\n',
    );
  });
  it("plural parameter definition", () => {
    expect(
      emit(script(defineFunction("h", [param("ns", "numbers")], "number", [returnValue(num(0))]))),
    ).toBe("function h(ns: numbers) :: number:\n    return 0\n");
  });
  it("call as an expression, a nested call, and a bare call statement", () => {
    expect(
      emit(
        script(onJoin([set(variable("x"), call("f", num(1), call("g", num(2)))), callStmt("h")])),
      ),
    ).toBe("on join:\n    set {x} to f(1, g(2))\n    h()\n");
  });
  it("call interpolated in a string, with a text literal argument", () => {
    expect(emit(script(onJoin([send(player(), fmt("r=", call("greet", str("World"))))])))).toBe(
      'on join:\n    send "r=%greet("World")%" to player\n',
    );
  });
  it("send accepts a bare call as the message", () => {
    expect(emit(script(onJoin([send(player(), call("greet", str("x")))])))).toBe(
      'on join:\n    send greet("x") to player\n',
    );
  });
  it("local variables and local lists", () => {
    expect(
      emit(
        script(
          onJoin([
            set(localVar("v"), num(1)),
            set(localList("l"), variable("src")),
            set(variable("dst"), localList("l")),
            add(localVar("v", player()), num(2)),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n    set {_v} to 1\n    set {_l::*} to {src}\n    set {dst} to {_l::*}\n    add 2 to {_v::%player%}\n",
    );
  });
  it("return and stop", () => {
    expect(
      emit(
        script(
          defineFunction("k", [], "number", [
            ifElse(equals(variable("a"), num(1)), [stopTrigger()]),
            returnValue(num(3)),
          ]),
        ),
      ),
    ).toBe("function k() :: number:\n    if {a} is 1:\n        stop\n    return 3\n");
  });
  it("api guards: defineFunction and param validation", () => {
    expect(() => defineFunction("bad name", [], null, [])).toThrow(RangeError);
    expect(() => defineFunction("ok", [], "integer" as never, [])).toThrow(RangeError);
    expect(() => param("x", "integer" as never)).toThrow(RangeError);
    expect(() => param("1x", "number")).toThrow(RangeError);
    expect(() =>
      defineFunction("two", [param("a", "numbers"), param("b", "number")], null, []),
    ).toThrow(RangeError);
    expect(() => call("bad name")).toThrow(RangeError);
    expect(() => localVar("")).toThrow(RangeError);
  });
});

describe("typed function handles (feedback E2)", () => {
  it("the fnhandles sample matches the golden fixture", () => {
    expect(emit(fnHandlesScript)).toBe(fixture("fnhandles.sk"));
  });
  it("script() unwraps handles to their definitions", () => {
    // Handles passed to script() land in the body as the plain
    // TopLevel definitions defineFunction would have produced.
    expect(fnHandlesScript.body.slice(0, 3).map((t) => t.kind)).toEqual([
      "function",
      "function",
      "function",
    ]);
    expect(emit(script(mmoXp))).toBe(emit(script(mmoXp.definition)));
    expect(mmoXp.definition.kind).toBe("function");
  });
  it("handle calls build the same nodes as call() / callStmt()", () => {
    expect(mmoXp(player(), str("hi"))).toEqual(call("mmoXp", player(), str("hi")));
    // (.stmt is compared through emit: both callStmt nodes carry a
    // source loc, which legitimately differs between call sites.)
    expect(emit(script(onJoin([announceXp.stmt(player(), num(1), bool(false))])))).toBe(
      emit(script(onJoin([callStmt("announceXp", player(), num(1), bool(false))]))),
    );
  });
  it("JS primitives are normalized by the declared parameter kind", () => {
    expect(emit(script(onJoin([set(variable("x"), mmoXp(player(), "hi"))])))).toBe(
      'on join:\n    set {x} to mmoXp(player, "hi")\n',
    );
    expect(emit(script(onJoin([announceXp.stmt(player(), 25, true)])))).toBe(
      "on join:\n    announceXp(player, 25, true)\n",
    );
  });
  it("a plural parameter flattens an array argument, and passes a single expression through", () => {
    expect(emit(script(onJoin([set(variable("x"), totalXp([num(1), num(2)]))])))).toBe(
      "on join:\n    set {x} to totalXp(1, 2)\n",
    );
    expect(emit(script(onJoin([set(variable("x"), totalXp(listVar("bonus")))])))).toBe(
      "on join:\n    set {x} to totalXp({bonus::*})\n",
    );
  });
  it("handle calls validate arity and argument kinds at runtime", () => {
    // The casts simulate a plain-JS caller bypassing the types.
    const looseCall = mmoXp as unknown as (...args: unknown[]) => unknown;
    expect(() => looseCall(player())).toThrow(RangeError);
    expect(() => looseCall(player(), "x", "extra")).toThrow(RangeError);
    expect(() => looseCall("Steve", "x")).toThrow(RangeError);
    const looseStmt = announceXp.stmt.bind(announceXp) as unknown as (
      ...args: unknown[]
    ) => unknown;
    expect(() => looseStmt(player(), "25", true)).toThrow(RangeError);
    expect(() => looseStmt(player(), 25)).toThrow(RangeError);
  });
  it("trailing default parameters may be omitted at runtime", () => {
    const withDefault = defineFn(
      "withDefault",
      [param("a", "number"), param("b", "number", num(7))],
      "number",
      [returnValue(localVar("a"))],
    );
    const looseCall = withDefault as unknown as (...args: unknown[]) => unknown;
    expect(emit(script(onJoin([set(variable("x"), looseCall(num(1)) as never)])))).toBe(
      "on join:\n    set {x} to withDefault(1)\n",
    );
    expect(() => looseCall()).toThrow(RangeError);
  });
  it("defineFn reuses defineFunction's validation", () => {
    expect(() => defineFn("bad name", [], null, [])).toThrow(RangeError);
    expect(() => defineFn("two", [param("a", "numbers"), param("b", "number")], null, [])).toThrow(
      RangeError,
    );
  });
});

describe("event cancellation state and handler priority (B2, 2026-11-13)", () => {
  const body = [broadcast(str("x"))];
  it("priority suffix comes after every filter slot", () => {
    expect(emit(script(onDamage(body, { priority: "highest" })))).toBe(
      'on damage with priority highest:\n    broadcast "x"\n',
    );
    expect(emit(script(onDamage(body, { victim: "zombie", priority: "lowest" })))).toBe(
      'on damage of zombie with priority lowest:\n    broadcast "x"\n',
    );
    expect(emit(script(onBlockBreak(body, { block: "stone", priority: "high" })))).toBe(
      'on block break of stone with priority high:\n    broadcast "x"\n',
    );
    expect(
      emit(script(onRightClick(body, { block: "stone", item: "stick", priority: "low" }))),
    ).toBe('on right click on stone with stick with priority low:\n    broadcast "x"\n');
    expect(emit(script(onDeath(body, { victim: "zombie", priority: "monitor" })))).toBe(
      'on death of zombie with priority monitor:\n    broadcast "x"\n',
    );
  });
  it("unfiltered builders take the priority in their options object", () => {
    expect(emit(script(onJoin(body, { priority: "low" })))).toBe(
      'on join with priority low:\n    broadcast "x"\n',
    );
    expect(emit(script(onRespawn(body, { priority: "monitor" })))).toBe(
      'on respawn with priority monitor:\n    broadcast "x"\n',
    );
    expect(emit(script(onPickup(body, { item: "wheat", priority: "normal" })))).toBe(
      'on pick up of wheat with priority normal:\n    broadcast "x"\n',
    );
    // No priority declared: the header is exactly the old form.
    expect(emit(script(onJoin(body)))).toBe('on join:\n    broadcast "x"\n');
    expect(emit(script(onJoin(body, {})))).toBe('on join:\n    broadcast "x"\n');
  });
  it("priority validation", () => {
    expect(() => onDamage(body, { priority: "super" as never })).toThrow(RangeError);
    expect(() => onJoin(body, { priority: "urgent" as never })).toThrow(RangeError);
    expect(() => onBlockBreak(body, { priority: "high", bogus: 1 } as never)).toThrow(RangeError);
  });
  it("the cancelled condition emits its native leaf forms", () => {
    expect(
      emit(script(onDamage([ifElse(eventCancelled(), [broadcast(str("was cancelled"))])]))),
    ).toBe('on damage:\n    if event is cancelled:\n        broadcast "was cancelled"\n');
    expect(emit(script(onDamage([ifElse(not(eventCancelled()), [broadcast(str("go"))])])))).toBe(
      'on damage:\n    if event is not cancelled:\n        broadcast "go"\n',
    );
    expect(emit(script(onJoin([whileLoop(eventCancelled(), [broadcast(str("spin"))])])))).toBe(
      'on join:\n    while event is cancelled:\n        broadcast "spin"\n',
    );
  });
  it("the IR carries the priority and the condition kind", () => {
    const ir = toIr(script(onDamage(body, { priority: "low" }))) as {
      body: { priority?: string }[];
    };
    expect(ir.body[0]?.priority).toBe("low");
    const ir2 = toIr(script(onJoin(body))) as { body: Record<string, unknown>[] };
    expect("priority" in (ir2.body[0] ?? {})).toBe(false);
    expect(
      isEngineOnlyScript(
        script(onDamage([ifElse(eventCancelled(), body)], { priority: "monitor" })),
      ),
    ).toBe(false);
  });
});

describe("more events (feedback D)", () => {
  const body = [broadcast(str("x"))];
  it("the five core headers", () => {
    expect(emit(script(onConsume(body)))).toBe('on consume:\n    broadcast "x"\n');
    expect(emit(script(onCraft(body)))).toBe('on craft:\n    broadcast "x"\n');
    expect(emit(script(onProjectileHit(body)))).toBe('on projectile hit:\n    broadcast "x"\n');
    expect(emit(script(onToggleSneak(body)))).toBe('on toggle sneak:\n    broadcast "x"\n');
    // The drag builder predates the batch; it now takes the
    // standard options object like every other event builder.
    expect(emit(script(onInventoryDrag(body)))).toBe('on inventory drag:\n    broadcast "x"\n');
    expect(emit(script(onInventoryDrag(body, { priority: "low" })))).toBe(
      'on inventory drag with priority low:\n    broadcast "x"\n',
    );
  });
  it("the new builders take priorities and validate them", () => {
    expect(emit(script(onConsume(body, { priority: "highest" })))).toBe(
      'on consume with priority highest:\n    broadcast "x"\n',
    );
    expect(emit(script(onToggleSneak(body, { priority: "monitor" })))).toBe(
      'on toggle sneak with priority monitor:\n    broadcast "x"\n',
    );
    expect(() => onCraft(body, { priority: "urgent" as never })).toThrow(RangeError);
    expect(() => onProjectileHit(body, { priority: "super" as never })).toThrow(RangeError);
  });
  it("the five core events are core language, not engine-only", () => {
    expect(isEngineOnlyScript(events4Script)).toBe(false);
    expect(
      isEngineOnlyScript(
        script(
          onConsume(body),
          onCraft(body),
          onProjectileHit(body),
          onToggleSneak(body),
          onInventoryDrag(body),
        ),
      ),
    ).toBe(false);
  });
  it("smelt and move are core language, not engine-only", () => {
    expect(isEngineOnlyScript(smeltScript)).toBe(false);
    expect(isEngineOnlyScript(moveScript)).toBe(false);
    expect(emit(script(onSmelt(body)))).toBe('on smelt:\n    broadcast "x"\n');
    expect(emit(script(onSmelt(body, { item: ["raw iron", "raw gold"] })))).toBe(
      'on smelt of raw iron or raw gold:\n    broadcast "x"\n',
    );
    expect(emit(script(onMove(body)))).toBe('on player move:\n    broadcast "x"\n');
  });
  it("areas are engine-only: no .sk form, IR carries the definition and events", () => {
    expect(isEngineOnlyScript(areasScript)).toBe(true);
    expect(() => emit(areasScript)).toThrow(/engine-only/);
    expect(isEngineOnlyScript(script(onAreaEnter(body)))).toBe(true);
    expect(isEngineOnlyScript(script(onAreaLeave(body)))).toBe(true);
    const ir = toIr(areasScript) as {
      body: { kind?: string; name?: string; event?: string }[];
    };
    expect(ir.body[0]?.kind).toBe("defineArea");
    expect(ir.body[0]?.name).toBe("extzone");
    expect(ir.body[1]?.event).toBe("areaEnter");
    expect(ir.body[2]?.event).toBe("areaLeave");
    expect(() =>
      defineArea("  ", location(num(0), num(0), num(0)), location(num(1), num(1), num(1))),
    ).toThrow(RangeError);
  });
  it("swap hand is engine-only: no .sk form, IR carries the event", () => {
    expect(isEngineOnlyScript(script(onSwapHand(body)))).toBe(true);
    expect(() => emit(script(onSwapHand(body)))).toThrow(/engine-only/);
    const ir = toIr(script(onSwapHand(body, { priority: "low" }))) as {
      body: { event?: string; priority?: string }[];
    };
    expect(ir.body[0]?.event).toBe("swapHand");
    expect(ir.body[0]?.priority).toBe("low");
  });
});

describe("event headers", () => {
  const body = [broadcast(str("x"))];
  it("join", () => {
    expect(emit(script(onJoin(body)))).toBe('on join:\n    broadcast "x"\n');
  });
  it("first join", () => {
    expect(emit(script(onFirstJoin(body)))).toBe('on first join:\n    broadcast "x"\n');
  });
  it("quit", () => {
    expect(emit(script(onQuit(body)))).toBe('on quit:\n    broadcast "x"\n');
  });
  it("chat", () => {
    expect(emit(script(onChat(body)))).toBe('on chat:\n    broadcast "x"\n');
  });
  it("death", () => {
    expect(emit(script(onDeath(body)))).toBe('on death:\n    broadcast "x"\n');
  });
});

describe("commands", () => {
  it("no argument", () => {
    expect(emit(script(command("home", null, [broadcast(str("x"))])))).toBe(
      'command /home:\n    trigger:\n        broadcast "x"\n',
    );
  });
  it("optional text argument uses [<text>]", () => {
    expect(emit(script(command("msg", "text", [broadcast(str("x"))])))).toBe(
      'command /msg [<text>]:\n    trigger:\n        broadcast "x"\n',
    );
  });
  it("required player argument uses <player>", () => {
    expect(emit(script(command("tp", "player", [broadcast(str("x"))], false)))).toBe(
      'command /tp <player>:\n    trigger:\n        broadcast "x"\n',
    );
  });
  it("integer argument", () => {
    expect(emit(script(command("give2", "integer", [broadcast(str("x"))])))).toBe(
      'command /give2 [<integer>]:\n    trigger:\n        broadcast "x"\n',
    );
  });
});

describe("commands (phase 20)", () => {
  it("multiple typed arguments, required and optional", () => {
    expect(
      emit(
        script(
          command(
            "mix",
            [cmdArg("player"), cmdArg("integer", true), cmdArg("text")],
            [broadcast(str("x"))],
          ),
        ),
      ),
    ).toBe('command /mix <player> [<integer>] <text>:\n    trigger:\n        broadcast "x"\n');
  });
  it("the newer argument types, with offline player spelled as two words", () => {
    expect(
      emit(
        script(
          command(
            "types",
            [cmdArg("number"), cmdArg("boolean"), cmdArg("item"), cmdArg("offlinePlayer")],
            [broadcast(str("x"))],
          ),
        ),
      ),
    ).toBe(
      'command /types <number> <boolean> <item> <offline player>:\n    trigger:\n        broadcast "x"\n',
    );
  });
  it("permission, usage and aliases sections precede the trigger", () => {
    expect(
      emit(
        script(
          command("adm", [cmdArg("integer")], [broadcast(str("x"))], {
            permission: "test.admin",
            usage: "/adm <n>",
            aliases: ["/ad2", "ad3"],
          }),
        ),
      ),
    ).toBe(
      'command /adm <integer>:\n    permission: test.admin\n    usage: /adm <n>\n    aliases: /ad2, ad3\n    trigger:\n        broadcast "x"\n',
    );
  });
  it("options also attach to the legacy single-argument form", () => {
    expect(
      emit(script(command("one", "text", [broadcast(str("x"))], { permission: "test.one" }))),
    ).toBe(
      'command /one [<text>]:\n    permission: test.one\n    trigger:\n        broadcast "x"\n',
    );
  });
  it("an unknown argument type and a boolean fourth argument are rejected", () => {
    expect(() => cmdArg("bogus" as never)).toThrow(RangeError);
    expect(() => command("x", [cmdArg("text")], [broadcast(str("x"))], true as never)).toThrow(
      RangeError,
    );
  });
});

describe("commands (feedback C6: cooldown + executable by)", () => {
  it("all four options emit after the phase-20 sections, before the trigger", () => {
    expect(
      emit(
        script(
          command("full", [], [broadcast(str("x"))], {
            permission: "test.full",
            cooldown: 5,
            cooldownMessage: "please wait",
            cooldownBypass: "test.full.bypass",
            executableBy: "players",
          }),
        ),
      ),
    ).toBe(
      'command /full:\n    permission: test.full\n    cooldown: 5 seconds\n    cooldown message: please wait\n    cooldown bypass: test.full.bypass\n    executable by: players\n    trigger:\n        broadcast "x"\n',
    );
  });
  it("a fractional cooldown prints plainly, like a timespan literal", () => {
    expect(emit(script(command("frac", [], [broadcast(str("x"))], { cooldown: 2.5 })))).toBe(
      'command /frac:\n    cooldown: 2.5 seconds\n    trigger:\n        broadcast "x"\n',
    );
  });
  it('executableBy "console" and "both" spellings', () => {
    expect(
      emit(script(command("conly", [], [broadcast(str("x"))], { executableBy: "console" }))),
    ).toBe('command /conly:\n    executable by: console\n    trigger:\n        broadcast "x"\n');
    expect(emit(script(command("both", [], [broadcast(str("x"))], { executableBy: "both" })))).toBe(
      'command /both:\n    executable by: players and console\n    trigger:\n        broadcast "x"\n',
    );
  });
  it("bad cooldown / message / bypass / executableBy values are rejected", () => {
    const body = [broadcast(str("x"))];
    expect(() => command("x", [], body, { cooldown: 0 })).toThrow(RangeError);
    expect(() => command("x", [], body, { cooldown: -1 })).toThrow(RangeError);
    expect(() => command("x", [], body, { cooldown: Number.NaN })).toThrow(RangeError);
    expect(() => command("x", [], body, { cooldown: Number.POSITIVE_INFINITY })).toThrow(
      RangeError,
    );
    expect(() => command("x", [], body, { cooldownMessage: "" })).toThrow(RangeError);
    expect(() => command("x", [], body, { cooldownMessage: "two\nlines" })).toThrow(RangeError);
    expect(() => command("x", [], body, { cooldownBypass: "" })).toThrow(RangeError);
    expect(() => command("x", [], body, { cooldownBypass: "has space" })).toThrow(RangeError);
    expect(() => command("x", [], body, { executableBy: "op" as never })).toThrow(RangeError);
  });
});

describe("effects", () => {
  it("send with plain string", () => {
    expect(emit(script(onJoin([send(player(), str("hi"))])))).toBe(
      'on join:\n    send "hi" to player\n',
    );
  });
  it("give with amount and item name", () => {
    expect(emit(script(onJoin([give(player(), "diamond sword", 2)])))).toBe(
      "on join:\n    give 2 diamond sword to player\n",
    );
  });
  it("teleport to a location expression", () => {
    expect(emit(script(onJoin([teleport(player(), locationOf(eventPlayer()))])))).toBe(
      "on join:\n    teleport player to location of event-player\n",
    );
  });
  it("set variable to string / number / boolean / item", () => {
    expect(emit(script(onJoin([set(variable("a"), str("v"))])))).toBe(
      'on join:\n    set {a} to "v"\n',
    );
    expect(emit(script(onJoin([set(variable("a"), num(42))])))).toBe(
      "on join:\n    set {a} to 42\n",
    );
    expect(emit(script(onJoin([set(variable("a"), bool(false))])))).toBe(
      "on join:\n    set {a} to false\n",
    );
    expect(emit(script(onJoin([set(variable("a"), item("stone"))])))).toBe(
      "on join:\n    set {a} to stone\n",
    );
  });
  it("add to an indexed variable", () => {
    expect(emit(script(onJoin([add(variable("coins", player()), num(5))])))).toBe(
      "on join:\n    add 5 to {coins::%player%}\n",
    );
  });
});

describe("conditions and control flow", () => {
  it("if with hasPermission, no else", () => {
    expect(
      emit(script(onJoin([ifElse(hasPermission(player(), "a.b"), [broadcast(str("y"))])]))),
    ).toBe('on join:\n    if player has permission "a.b":\n        broadcast "y"\n');
  });
  it("if/else with isOp", () => {
    expect(
      emit(
        script(
          onJoin([ifElse(isOp(player()), [broadcast(str("op"))], [broadcast(str("not op"))])]),
        ),
      ),
    ).toBe(
      'on join:\n    if player is op:\n        broadcast "op"\n    else:\n        broadcast "not op"\n',
    );
  });
  it("loop all players exposes loop-player", () => {
    expect(emit(script(onJoin([loopPlayers([send(loopPlayer(), str("hi"))])])))).toBe(
      'on join:\n    loop all players:\n        send "hi" to loop-player\n',
    );
  });
});

describe("expressions inside format strings", () => {
  it("all expression kinds embed correctly", () => {
    const msg = fmt(
      "p=",
      player(),
      " e=",
      eventPlayer(),
      " l=",
      loopPlayer(),
      " a=",
      argument(2),
      " m=",
      chatMessage(),
      " v=",
      variable("score", player()),
      " n=",
      num(7),
      " b=",
      bool(true),
      " i=",
      item("apple"),
      " loc=",
      locationOf(player()),
    );
    expect(emit(script(onJoin([broadcast(msg)])))).toBe(
      'on join:\n    broadcast "p=%player% e=%event-player% l=%loop-player% a=%arg-2% m=%message% v=%{score::%player%}% n=7 b=true i=apple loc=%location of player%"\n',
    );
  });
  it("nested format flattens into the enclosing string", () => {
    const msg = fmt("outer ", fmt("inner ", player()));
    expect(emit(script(onJoin([broadcast(msg)])))).toBe(
      'on join:\n    broadcast "outer inner %player%"\n',
    );
  });
  it("format in value position becomes a quoted string", () => {
    expect(emit(script(onJoin([set(variable("a"), fmt("x ", player()))])))).toBe(
      'on join:\n    set {a} to "x %player%"\n',
    );
  });
});

describe("tagged templates (feedback E5)", () => {
  it("t`` builds exactly the node fmt() builds", () => {
    expect(t`a${player()}b`).toEqual(fmt("a", player(), "b"));
    expect(t`&a${player()} &f+${variable("xp")} XP`).toEqual(
      fmt("&a", player(), " &f+", variable("xp"), " XP"),
    );
  });
  it("string, number and boolean interpolations merge into the adjacent literal text", () => {
    expect(t`a${"x"}${1}${true}b`).toEqual(fmt("ax1trueb"));
    expect(t`${"pre "}${player()}`).toEqual(fmt("pre ", player()));
    expect(emit(script(onJoin([broadcast(t`&a${"Bonus"} &f+${25} XP`)])))).toBe(
      'on join:\n    broadcast "&aBonus &f+25 XP"\n',
    );
  });
  it("empty literal parts are dropped", () => {
    expect(t``).toEqual(fmt());
    expect(t`${player()}`).toEqual(fmt(player()));
    expect(t`a${player()}`).toEqual(fmt("a", player()));
    expect(emit(script(onJoin([broadcast(t`a${player()}b`)])))).toBe(
      emit(script(onJoin([broadcast(fmt("a", player(), "b"))]))),
    );
  });
  it("t`` composes inside fmt() and fmt() inside t``, flattening like nested fmt()", () => {
    expect(emit(script(onJoin([broadcast(fmt("outer ", t`inner ${player()}`))])))).toBe(
      'on join:\n    broadcast "outer inner %player%"\n',
    );
    expect(emit(script(onJoin([broadcast(t`wrap ${fmt("inner ", player())} end`)])))).toBe(
      'on join:\n    broadcast "wrap inner %player% end"\n',
    );
  });
  it("the tagged sample is core language, not engine-only", () => {
    expect(isEngineOnlyScript(taggedScript)).toBe(false);
  });
});

describe("string escaping", () => {
  it("quotes are doubled and percent is doubled in literals", () => {
    expect(emit(script(onJoin([broadcast(str('100% "done"'))])))).toBe(
      'on join:\n    broadcast "100%% ""done"""\n',
    );
  });
  it("escaping applies to format literal parts but not to expression placeholders", () => {
    expect(emit(script(onJoin([broadcast(fmt("50% off, ", player(), "!"))])))).toBe(
      'on join:\n    broadcast "50%% off, %player%!"\n',
    );
  });
  it("escaping applies to permission strings", () => {
    expect(
      emit(script(onJoin([ifElse(hasPermission(player(), 'we"ird'), [broadcast(str("y"))])]))),
    ).toBe('on join:\n    if player has permission "we""ird":\n        broadcast "y"\n');
  });
});

describe("victim expression (death events have no player)", () => {
  it("emits victim in value and string positions", () => {
    expect(
      emit(
        script(
          onDeath([
            add(variable("deaths", victim()), num(1)),
            send(victim(), fmt("total: ", variable("deaths", victim()))),
          ]),
        ),
      ),
    ).toBe(
      'on death:\n    add 1 to {deaths::%victim%}\n    send "total: %{deaths::%victim%}%" to victim\n',
    );
  });
});

describe("comparisons (phase 11)", () => {
  const wrap = (cond: Parameters<typeof ifElse>[0], elseBody?: Parameters<typeof ifElse>[2]) =>
    emit(script(onJoin([ifElse(cond, [broadcast(str("y"))], elseBody)])));
  it("equals / notEquals over text and numbers", () => {
    expect(wrap(equals(chatMessage(), str("ping")))).toBe(
      'on join:\n    if message is "ping":\n        broadcast "y"\n',
    );
    expect(wrap(notEquals(variable("count"), num(0)))).toBe(
      'on join:\n    if {count} is not 0:\n        broadcast "y"\n',
    );
  });
  it("ordering comparisons", () => {
    expect(wrap(greaterThan(variable("count"), num(5)))).toBe(
      'on join:\n    if {count} is greater than 5:\n        broadcast "y"\n',
    );
    expect(wrap(greaterOrEqual(argument(1), num(100)))).toBe(
      'on join:\n    if arg-1 is greater than or equal to 100:\n        broadcast "y"\n',
    );
    expect(wrap(lessThan(variable("count"), num(5)))).toBe(
      'on join:\n    if {count} is less than 5:\n        broadcast "y"\n',
    );
    expect(wrap(lessOrEqual(variable("count"), num(5)))).toBe(
      'on join:\n    if {count} is less than or equal to 5:\n        broadcast "y"\n',
    );
  });
  it("an arithmetic operand is parenthesized", () => {
    expect(wrap(equals(plus(variable("count"), num(1)), num(5)))).toBe(
      'on join:\n    if ({count} + 1) is 5:\n        broadcast "y"\n',
    );
  });
});

describe("logic conditions lower to control flow (phase 11)", () => {
  const y = [broadcast(str("y"))];
  const n = [broadcast(str("n"))];
  it("and without else nests the second check", () => {
    expect(
      emit(script(onJoin([ifElse(and(isOp(player()), hasPermission(player(), "a.b")), y)]))),
    ).toBe(
      'on join:\n    if player is op:\n        if player has permission "a.b":\n            broadcast "y"\n',
    );
  });
  it("and with else duplicates the else branch", () => {
    expect(
      emit(
        script(
          onJoin([ifElse(and(equals(variable("a"), num(1)), equals(variable("b"), num(2))), y, n)]),
        ),
      ),
    ).toBe(
      'on join:\n    if {a} is 1:\n        if {b} is 2:\n            broadcast "y"\n        else:\n            broadcast "n"\n    else:\n        broadcast "n"\n',
    );
  });
  it("or with else nests the second check in the else branch", () => {
    expect(
      emit(
        script(
          onJoin([ifElse(or(equals(variable("a"), num(1)), equals(variable("b"), num(2))), y, n)]),
        ),
      ),
    ).toBe(
      'on join:\n    if {a} is 1:\n        broadcast "y"\n    else:\n        if {b} is 2:\n            broadcast "y"\n        else:\n            broadcast "n"\n',
    );
  });
  it("not over a leaf uses the native negated form when there is no else", () => {
    expect(emit(script(onJoin([ifElse(not(isOp(player())), y)])))).toBe(
      'on join:\n    if player is not op:\n        broadcast "y"\n',
    );
    expect(emit(script(onJoin([ifElse(not(greaterThan(variable("a"), num(5))), y)])))).toBe(
      'on join:\n    if {a} is not greater than 5:\n        broadcast "y"\n',
    );
    expect(emit(script(onJoin([ifElse(not(hasPermission(player(), "a.b")), y)])))).toBe(
      'on join:\n    if player does not have permission "a.b":\n        broadcast "y"\n',
    );
  });
  it("not with an else swaps the branches", () => {
    expect(emit(script(onJoin([ifElse(not(isOp(player())), y, n)])))).toBe(
      'on join:\n    if player is op:\n        broadcast "n"\n    else:\n        broadcast "y"\n',
    );
  });
  it("not over and applies De Morgan", () => {
    expect(
      emit(script(onJoin([ifElse(not(and(isOp(player()), equals(variable("a"), num(1)))), y)]))),
    ).toBe(
      'on join:\n    if player is op:\n        if {a} is not 1:\n            broadcast "y"\n    else:\n        broadcast "y"\n',
    );
  });
  it("double negation collapses", () => {
    expect(emit(script(onJoin([ifElse(not(not(isOp(player()))), y)])))).toBe(
      'on join:\n    if player is op:\n        broadcast "y"\n',
    );
  });
  it("three-way and folds into nested checks", () => {
    expect(
      emit(
        script(
          onJoin([
            ifElse(
              and(
                equals(variable("a"), num(1)),
                equals(variable("b"), num(2)),
                equals(variable("c"), num(3)),
              ),
              y,
            ),
          ]),
        ),
      ),
    ).toBe(
      'on join:\n    if {a} is 1:\n        if {b} is 2:\n            if {c} is 3:\n                broadcast "y"\n',
    );
  });
});

describe("boolean expressions as conditions (feedback E3/E4)", () => {
  const y = [broadcast(str("y"))];
  const n = [broadcast(str("n"))];
  it("a boolean variable lowers to `is true` in an if head, with and without else", () => {
    expect(emit(script(onJoin([ifElse(localVar("t"), y)])))).toBe(
      'on join:\n    if {_t} is true:\n        broadcast "y"\n',
    );
    expect(emit(script(onJoin([ifElse(variable("flag"), y, n)])))).toBe(
      'on join:\n    if {flag} is true:\n        broadcast "y"\n    else:\n        broadcast "n"\n',
    );
  });
  it("a boolean-returning function call lowers to `is true`", () => {
    expect(emit(script(onJoin([ifElse(call("pbool", bool(true)), y)])))).toBe(
      'on join:\n    if pbool(true) is true:\n        broadcast "y"\n',
    );
  });
  it("a boolean expression heads a while loop as `is true`", () => {
    expect(emit(script(onJoin([whileLoop(localVar("go"), y)])))).toBe(
      'on join:\n    while {_go} is true:\n        broadcast "y"\n',
    );
    expect(emit(script(onJoin([whileLoop(call("pbool", bool(true)), y)])))).toBe(
      'on join:\n    while pbool(true) is true:\n        broadcast "y"\n',
    );
  });
  it("and / or / not accept boolean expressions", () => {
    expect(emit(script(onJoin([ifElse(and(localVar("a"), localVar("b")), y)])))).toBe(
      'on join:\n    if {_a} is true:\n        if {_b} is true:\n            broadcast "y"\n',
    );
    expect(emit(script(onJoin([ifElse(or(localVar("a"), bool(false)), y, n)])))).toBe(
      'on join:\n    if {_a} is true:\n        broadcast "y"\n    else:\n        if false is true:\n            broadcast "y"\n        else:\n            broadcast "n"\n',
    );
    expect(emit(script(onJoin([ifElse(not(localVar("f")), y)])))).toBe(
      'on join:\n    if {_f} is not true:\n        broadcast "y"\n',
    );
  });
  it("when is ifElse sugar over a CondLike", () => {
    expect(emit(script(onJoin([when(localVar("t"), broadcast(str("y")))])))).toBe(
      'on join:\n    if {_t} is true:\n        broadcast "y"\n',
    );
    expect(emit(script(onJoin([when(isOp(player()), broadcast(str("y")))])))).toBe(
      'on join:\n    if player is op:\n        broadcast "y"\n',
    );
  });
  it("unless lowers through not(), not an empty-then if/else", () => {
    expect(emit(script(onJoin([unless(localVar("f"), broadcast(str("y")))])))).toBe(
      'on join:\n    if {_f} is not true:\n        broadcast "y"\n',
    );
    expect(emit(script(onJoin([unless(isOp(player()), broadcast(str("y")))])))).toBe(
      'on join:\n    if player is not op:\n        broadcast "y"\n',
    );
  });
  it("stopIf is an if holding only a stop", () => {
    expect(emit(script(onJoin([stopIf(localVar("t")), broadcast(str("after"))])))).toBe(
      'on join:\n    if {_t} is true:\n        stop\n    broadcast "after"\n',
    );
    expect(emit(script(onJoin([stopIf(equals(variable("a"), num(1)))])))).toBe(
      "on join:\n    if {a} is 1:\n        stop\n",
    );
  });
  it("the sample is core language, not engine-only", () => {
    expect(isEngineOnlyScript(boolcondScript)).toBe(false);
  });
});

describe("arithmetic expressions (phase 11)", () => {
  it("four operations and remainder in value position", () => {
    expect(emit(script(onJoin([set(variable("a"), plus(num(1), num(2)))])))).toBe(
      "on join:\n    set {a} to (1 + 2)\n",
    );
    expect(emit(script(onJoin([set(variable("a"), minus(num(5), num(3)))])))).toBe(
      "on join:\n    set {a} to (5 - 3)\n",
    );
    expect(emit(script(onJoin([set(variable("a"), times(num(3), num(4)))])))).toBe(
      "on join:\n    set {a} to (3 * 4)\n",
    );
    expect(emit(script(onJoin([set(variable("a"), dividedBy(num(7), num(2)))])))).toBe(
      "on join:\n    set {a} to (7 / 2)\n",
    );
    expect(emit(script(onJoin([set(variable("a"), remainder(num(7), num(3)))])))).toBe(
      "on join:\n    set {a} to mod(7, 3)\n",
    );
  });
  it("nesting parenthesizes every level", () => {
    expect(emit(script(onJoin([set(variable("a"), times(plus(num(1), num(2)), num(3)))])))).toBe(
      "on join:\n    set {a} to ((1 + 2) * 3)\n",
    );
    expect(
      emit(script(onJoin([set(variable("a"), remainder(plus(num(7), num(1)), num(3)))]))),
    ).toBe("on join:\n    set {a} to mod((7 + 1), 3)\n");
  });
  it("arithmetic embeds in format strings", () => {
    expect(emit(script(onJoin([broadcast(fmt("total: ", plus(variable("a"), num(1))))])))).toBe(
      'on join:\n    broadcast "total: %({a} + 1)%"\n',
    );
  });
});

describe("list variables (phase 12)", () => {
  it("add / remove / delete statements", () => {
    expect(emit(script(onJoin([listAdd(listVar("groceries"), str("milk"))])))).toBe(
      'on join:\n    add "milk" to {groceries::*}\n',
    );
    expect(emit(script(onJoin([listRemove(listVar("groceries"), argument(1))])))).toBe(
      "on join:\n    remove arg-1 from {groceries::*}\n",
    );
    expect(emit(script(onJoin([deleteVar(variable("groceries", num(2)))])))).toBe(
      "on join:\n    delete {groceries::%2%}\n",
    );
    expect(emit(script(onJoin([deleteVar(listVar("groceries"))])))).toBe(
      "on join:\n    delete {groceries::*}\n",
    );
    expect(emit(script(onJoin([deleteVar(variable("plain"))])))).toBe(
      "on join:\n    delete {plain}\n",
    );
  });
  it("size and whole-list expressions in value and string positions", () => {
    expect(emit(script(onJoin([set(variable("n"), listSize(listVar("groceries")))])))).toBe(
      "on join:\n    set {n} to size of {groceries::*}\n",
    );
    expect(
      emit(
        script(
          onJoin([
            broadcast(fmt("n=", listSize(listVar("groceries")), " all=", listVar("groceries"))),
          ]),
        ),
      ),
    ).toBe('on join:\n    broadcast "n=%size of {groceries::*}% all=%{groceries::*}%"\n');
  });
  it("list loop exposes loop-index and loop-value", () => {
    expect(
      emit(
        script(
          onJoin([
            loopList(listVar("groceries"), [
              send(player(), fmt("item ", loopIndex(), ": ", loopValue())),
            ]),
          ]),
        ),
      ),
    ).toBe(
      'on join:\n    loop {groceries::*}:\n        send "item %loop-index%: %loop-value%" to player\n',
    );
  });
});

describe("loops, while and wait (phase 12)", () => {
  it("times loop and range loop", () => {
    expect(emit(script(onJoin([loopTimes(num(3), [broadcast(str("x"))])])))).toBe(
      'on join:\n    loop 3 times:\n        broadcast "x"\n',
    );
    expect(emit(script(onJoin([loopTimes(argument(1), [broadcast(str("x"))])])))).toBe(
      'on join:\n    loop arg-1 times:\n        broadcast "x"\n',
    );
    expect(
      emit(script(onJoin([loopRange(num(2), num(4), [broadcast(fmt("v=", loopValue()))])]))),
    ).toBe('on join:\n    loop numbers from 2 to 4:\n        broadcast "v=%loop-value%"\n');
  });
  it("while with a leaf condition and with not(leaf)", () => {
    expect(
      emit(
        script(onJoin([whileLoop(lessThan(variable("n"), num(3)), [add(variable("n"), num(1))])])),
      ),
    ).toBe("on join:\n    while {n} is less than 3:\n        add 1 to {n}\n");
    expect(
      emit(
        script(
          onJoin([whileLoop(not(equals(variable("n"), num(3))), [add(variable("n"), num(1))])]),
        ),
      ),
    ).toBe("on join:\n    while {n} is not 3:\n        add 1 to {n}\n");
  });
  it("wait in each unit", () => {
    expect(emit(script(onJoin([wait(num(20), "ticks")])))).toBe("on join:\n    wait 20 ticks\n");
    expect(emit(script(onJoin([wait(num(2), "seconds")])))).toBe("on join:\n    wait 2 seconds\n");
    expect(emit(script(onJoin([wait(num(1), "minutes")])))).toBe("on join:\n    wait 1 minutes\n");
    expect(emit(script(onJoin([wait(variable("delay"), "seconds")])))).toBe(
      "on join:\n    wait {delay} seconds\n",
    );
  });
});

describe("api guards", () => {
  it("whileLoop rejects composite conditions", () => {
    expect(() => whileLoop(and(isOp(player()), equals(variable("a"), num(1))), [])).toThrow(
      RangeError,
    );
    expect(() => whileLoop(or(isOp(player()), isOp(player())), [])).toThrow(RangeError);
    expect(() => whileLoop(not(and(isOp(player()), isOp(player()))), [])).toThrow(RangeError);
    expect(() => whileLoop(not(not(isOp(player()))), [])).toThrow(RangeError);
  });
  it("listVar rejects an empty name", () => {
    expect(() => listVar("")).toThrow(RangeError);
    expect(() => listVar("  ")).toThrow(RangeError);
  });
  it("and()/or() reject fewer than two conditions", () => {
    expect(() => and(isOp(player()))).toThrow(RangeError);
    expect(() => or()).toThrow(RangeError);
  });
  it("argument() rejects index 0 and non-integers", () => {
    expect(() => argument(0)).toThrow(RangeError);
    expect(() => argument(1.5)).toThrow(RangeError);
  });
  it("blocks are separated by exactly one blank line and file ends with newline", () => {
    const out = emit(script(onJoin([broadcast(str("a"))]), onQuit([broadcast(str("b"))])));
    expect(out).toBe('on join:\n    broadcast "a"\n\non quit:\n    broadcast "b"\n');
  });
});

describe("text operations (phase 15)", () => {
  it("length, substring family and case conversion in value position", () => {
    expect(
      emit(
        script(
          onJoin([
            set(variable("a"), textLength(str("hello"))),
            set(variable("b"), substring(localVar("s"), num(2), num(4))),
            set(variable("c"), firstChars(localVar("s"), num(2))),
            set(variable("d"), lastChars(localVar("s"), num(2))),
            set(variable("e"), charAt(localVar("s"), num(1))),
            set(variable("f"), upperCase(localVar("s"))),
            set(variable("g"), lowerCase(localVar("s"))),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        '    set {a} to length of "hello"\n' +
        "    set {b} to substring of {_s} from 2 to 4\n" +
        "    set {c} to first 2 characters of {_s}\n" +
        "    set {d} to last 2 characters of {_s}\n" +
        "    set {e} to character at 1 in {_s}\n" +
        "    set {f} to {_s} in uppercase\n" +
        "    set {g} to {_s} in lowercase\n",
    );
  });
  it("split and join forms", () => {
    expect(
      emit(
        script(
          onJoin([
            set(localList("p"), splitText(str("a,b"), str(","))),
            set(localList("q"), splitText(str("aAb"), str("a"), true)),
            set(variable("a"), joinText(localList("p"), str("-"))),
            set(variable("b"), joinText(localList("p"))),
            set(variable("c"), joinText(splitText(argument(1), str(",")), str("+"))),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        '    set {_p::*} to split "a,b" at ","\n' +
        '    set {_q::*} to split "aAb" at "a" with case sensitivity\n' +
        '    set {a} to join {_p::*} with "-"\n' +
        "    set {b} to join {_p::*}\n" +
        '    set {c} to join split arg-1 at "," with "+"\n',
    );
  });
  it("color expressions in value position", () => {
    expect(
      emit(
        script(
          onJoin([
            set(variable("a"), colored(str("&aX"))),
            set(variable("b"), formatted(str("<b>Bold</b>"))),
            set(variable("c"), uncolored(variable("a"))),
            set(variable("d"), unformatted(variable("a"))),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        '    set {a} to colored "&aX"\n' +
        '    set {b} to formatted "<b>Bold</b>"\n' +
        "    set {c} to uncolored {a}\n" +
        "    set {d} to unformatted {a}\n",
    );
  });
  it("text conditions and their native negations", () => {
    expect(
      emit(
        script(
          onJoin([
            ifElse(contains(localVar("s"), str("ell")), [broadcast(str("y"))]),
            ifElse(not(contains(localVar("s"), str("z"))), [broadcast(str("y"))]),
            ifElse(startsWith(localVar("s"), str("he")), [broadcast(str("y"))]),
            ifElse(not(startsWith(localVar("s"), str("x"))), [broadcast(str("y"))]),
            ifElse(endsWith(localVar("s"), str("lo")), [broadcast(str("y"))]),
            ifElse(not(endsWith(localVar("s"), str("x"))), [broadcast(str("y"))]),
            ifElse(contains(listVar("l"), str("banana")), [broadcast(str("y"))]),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        '    if {_s} contains "ell":\n' +
        '        broadcast "y"\n' +
        '    if {_s} does not contain "z":\n' +
        '        broadcast "y"\n' +
        '    if {_s} starts with "he":\n' +
        '        broadcast "y"\n' +
        '    if {_s} does not start with "x":\n' +
        '        broadcast "y"\n' +
        '    if {_s} ends with "lo":\n' +
        '        broadcast "y"\n' +
        '    if {_s} does not end with "x":\n' +
        '        broadcast "y"\n' +
        '    if {l::*} contains "banana":\n' +
        '        broadcast "y"\n',
    );
  });
  it("text conditions can head a while loop", () => {
    expect(
      emit(
        script(
          onJoin([
            whileLoop(contains(localVar("s"), str("x")), [broadcast(str("y"))]),
            whileLoop(not(startsWith(localVar("s"), str("x"))), [broadcast(str("y"))]),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        '    while {_s} contains "x":\n' +
        '        broadcast "y"\n' +
        '    while {_s} does not start with "x":\n' +
        '        broadcast "y"\n',
    );
  });
  it("replace statements", () => {
    expect(
      emit(
        script(
          onJoin([
            replaceAllIn(localVar("t"), str("a"), str("o")),
            replaceFirstIn(localVar("t"), str("a"), str("o")),
            replaceAllIn(variable("g"), str("a"), str("o"), true),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        '    replace all "a" in {_t} with "o"\n' +
        '    replace first "a" in {_t} with "o"\n' +
        '    replace all "a" in {g} with "o" with case sensitivity\n',
    );
  });
  it("text expressions interpolate into format strings", () => {
    expect(
      emit(
        script(
          onJoin([
            broadcast(
              fmt(
                "len=",
                textLength(localVar("s")),
                " up=",
                upperCase(localVar("s")),
                " has=",
                joinText(splitText(localVar("s"), str(",")), str("+")),
              ),
            ),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        '    broadcast "len=%length of {_s}% up=%{_s} in uppercase% has=%join split {_s} at "," with "+"%"\n',
    );
  });
  it("the text sample is core language, not engine-only", () => {
    expect(isEngineOnlyScript(textScript)).toBe(false);
  });
});

describe("items, inventories and GUIs (phase 17)", () => {
  it("item construction suffixes compose in value position", () => {
    expect(
      emit(
        script(
          onJoin([
            set(variable("a"), withName(item("diamond sword"), str("Gem Blade"))),
            set(variable("b"), withLore(item("diamond"), str("one"), str("two"), str("three"))),
            set(variable("c"), withAmount(item("stone"), num(3))),
            set(
              variable("d"),
              withAmount(
                withLore(withName(item("diamond sword"), str("Gem")), str("line")),
                num(2),
              ),
            ),
            set(variable("e"), withName(localVar("base"), variable("n"))),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        '    set {a} to diamond sword named "Gem Blade"\n' +
        '    set {b} to diamond with lore "one", "two" and "three"\n' +
        "    set {c} to 3 of stone\n" +
        '    set {d} to 2 of diamond sword named "Gem" with lore "line"\n' +
        "    set {e} to {_base} named {n}\n",
    );
  });
  it("meta statements rewrite the item a variable holds", () => {
    expect(
      emit(
        script(
          onJoin([
            setItemName(localVar("i"), str("Renamed")),
            setItemLore(localVar("i"), str("only line")),
            setItemAmount(localVar("i"), num(5)),
            giveItem(player(), localVar("i")),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        '    set name of {_i} to "Renamed"\n' +
        '    set lore of {_i} to "only line"\n' +
        "    set amount of {_i} to 5\n" +
        "    give {_i} to player\n",
    );
  });
  it("name, lore and amount reads in value and string positions", () => {
    expect(
      emit(
        script(
          onJoin([
            set(variable("a"), nameOf(variable("i"))),
            set(localList("l"), loreOf(variable("i"))),
            set(variable("n"), amountOf(variable("i"))),
            broadcast(fmt("n=", nameOf(eventInventory()), " a=", amountOf(eventItem()))),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        "    set {a} to name of {i}\n" +
        "    set {_l::*} to lore of {i}\n" +
        "    set {n} to amount of {i}\n" +
        '    broadcast "n=%name of event-inventory% a=%amount of event-item%"\n',
    );
  });
  it("inventory values and slot access", () => {
    expect(
      emit(
        script(
          onJoin([
            set(localVar("inv"), chestInventory(num(2), str("Box"))),
            set(localVar("plain"), chestInventory(num(1))),
            setSlot(localVar("inv"), num(4), item("emerald")),
            setSlot(currentInventoryOf(player()), num(0), slotItem(localVar("inv"), num(4))),
            setSlot(player(), num(9), item("stone")),
            openInventory(player(), localVar("inv")),
            closeInventory(player()),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        '    set {_inv} to chest inventory with 2 rows named "Box"\n' +
        "    set {_plain} to chest inventory with 1 rows\n" +
        "    set slot 4 of {_inv} to emerald\n" +
        "    set slot 0 of player's current inventory to slot 4 of {_inv}\n" +
        "    set slot 9 of player to stone\n" +
        "    open {_inv} to player\n" +
        "    close player's inventory\n",
    );
  });
  it("open GUI direct form, with and without a title", () => {
    expect(emit(script(onJoin([openGui(player(), num(3), str("Shop Menu"))])))).toBe(
      'on join:\n    open chest inventory with 3 rows named "Shop Menu" to player\n',
    );
    expect(emit(script(onJoin([openGui(player(), num(2))])))).toBe(
      "on join:\n    open chest inventory with 2 rows to player\n",
    );
  });
  it("inventory event headers and values", () => {
    const body = [broadcast(str("x"))];
    expect(emit(script(onInventoryClick(body)))).toBe('on inventory click:\n    broadcast "x"\n');
    expect(emit(script(onInventoryClose(body)))).toBe('on inventory close:\n    broadcast "x"\n');
    expect(
      emit(
        script(
          onInventoryClick([
            broadcast(
              fmt(
                "s=",
                clickedSlotIndex(),
                " r=",
                clickedRawSlotIndex(),
                " inv=",
                eventInventory(),
                " it=",
                eventItem(),
              ),
            ),
          ]),
        ),
      ),
    ).toBe(
      "on inventory click:\n" +
        '    broadcast "s=%index of event-slot% r=%raw index of event-slot% inv=%event-inventory% it=%event-item%"\n',
    );
  });
  it("api guards: lore needs at least one line", () => {
    expect(() => withLore(item("stone"))).toThrow(RangeError);
    expect(() => setItemLore(localVar("i"))).toThrow(RangeError);
  });
  it("the GUI sample is core language, not engine-only", () => {
    expect(isEngineOnlyScript(guiScript)).toBe(false);
  });
});

describe("world operations and periodical events (phase 18)", () => {
  it("block, location, coordinate and offset expressions in value position", () => {
    expect(
      emit(
        script(
          onJoin([
            set(localVar("b"), blockAt(localVar("l"))),
            set(localVar("l2"), location(num(10), num(64), num(-5))),
            set(localVar("l3"), location(num(10), num(64), num(-5), world("world"))),
            set(localVar("x"), xOf(localVar("l"))),
            set(localVar("y"), yOf(localVar("l"))),
            set(localVar("z"), zOf(localVar("l"))),
            set(localVar("o"), offsetLocation(localVar("l"), num(2), num(0), num(-1))),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        "    set {_b} to block at {_l}\n" +
        "    set {_l2} to location(10, 64, -5)\n" +
        '    set {_l3} to location(10, 64, -5, world "world")\n' +
        "    set {_x} to x-coordinate of {_l}\n" +
        "    set {_y} to y-coordinate of {_l}\n" +
        "    set {_z} to z-coordinate of {_l}\n" +
        "    set {_o} to {_l} ~ vector(2, 0, -1)\n",
    );
  });
  it("relative blocks: every direction phrase, with and without a count", () => {
    expect(
      emit(
        script(
          onJoin([
            set(localVar("a"), relativeBlock(eventBlock(), "above")),
            set(localVar("b"), relativeBlock(eventBlock(), "below", 2)),
            set(localVar("c"), relativeBlock(eventBlock(), "north")),
            set(localVar("d"), relativeBlock(eventBlock(), "south", 3)),
            set(localVar("e"), relativeBlock(eventBlock(), "east")),
            set(localVar("f"), relativeBlock(eventBlock(), "west")),
            set(localVar("g"), relativeBlock(eventBlock(), "front")),
            set(localVar("h"), relativeBlock(eventBlock(), "behind", 2)),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        "    set {_a} to block above event-block\n" +
        "    set {_b} to block 2 below event-block\n" +
        "    set {_c} to block north of event-block\n" +
        "    set {_d} to block 3 south of event-block\n" +
        "    set {_e} to block east of event-block\n" +
        "    set {_f} to block west of event-block\n" +
        "    set {_g} to block in front of event-block\n" +
        "    set {_h} to block 2 behind event-block\n",
    );
  });
  it("world, time and weather expressions and statements", () => {
    expect(
      emit(
        script(
          onJoin([
            set(localVar("w"), world("world")),
            set(localVar("w2"), worldOf(player())),
            set(localVar("t"), worldTime(localVar("w"))),
            set(localVar("x"), worldWeather(localVar("w"))),
            ifElse(equals(localVar("x"), weatherType("rain")), [broadcast(str("wet"))]),
            ifElse(equals(localVar("t"), clockTime("13:00")), [broadcast(str("one"))]),
            setWorldTime(localVar("w"), clockTime("6:00")),
            setWorldTime(localVar("w"), localVar("t")),
            setWorldWeather(localVar("w"), "thunder"),
            setBlockAt(localVar("l"), item("gold block")),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        '    set {_w} to world "world"\n' +
        "    set {_w2} to world of player\n" +
        "    set {_t} to time in {_w}\n" +
        "    set {_x} to weather in {_w}\n" +
        "    if {_x} is rain:\n" +
        '        broadcast "wet"\n' +
        "    if {_t} is 13:00:\n" +
        '        broadcast "one"\n' +
        "    set time in {_w} to 6:00\n" +
        "    set time in {_w} to {_t}\n" +
        "    set weather in {_w} to thunder\n" +
        "    set block at {_l} to gold block\n",
    );
  });
  it("periodical headers in each unit, fractional amounts included", () => {
    const body = [broadcast(str("x"))];
    expect(emit(script(every(3, "seconds", body)))).toBe('every 3 seconds:\n    broadcast "x"\n');
    expect(emit(script(every(2.5, "seconds", body)))).toBe(
      'every 2.5 seconds:\n    broadcast "x"\n',
    );
    expect(emit(script(every(40, "ticks", body)))).toBe('every 40 ticks:\n    broadcast "x"\n');
    expect(emit(script(every(1, "minutes", body)))).toBe('every 1 minutes:\n    broadcast "x"\n');
  });
  it("api guards: period, clock, weather and direction validation", () => {
    expect(() => every(0, "seconds", [])).toThrow(RangeError);
    expect(() => every(-1, "seconds", [])).toThrow(RangeError);
    expect(() => every(1, "hours" as never, [])).toThrow(RangeError);
    expect(() => clockTime("25:00")).toThrow(RangeError);
    expect(() => clockTime("9:60")).toThrow(RangeError);
    expect(() => clockTime("nine")).toThrow(RangeError);
    expect(() => weatherType("snow" as never)).toThrow(RangeError);
    expect(() => setWorldWeather(world("world"), "snow" as never)).toThrow(RangeError);
    expect(() => world("")).toThrow(RangeError);
    expect(() => relativeBlock(eventBlock(), "up" as never)).toThrow(RangeError);
    expect(() => relativeBlock(eventBlock(), "above", 0)).toThrow(RangeError);
    // clockTime canonicalizes: a padded hour reads back unpadded.
    expect(emit(script(onJoin([setWorldTime(world("world"), clockTime("06:05"))])))).toBe(
      'on join:\n    set time in world "world" to 6:05\n',
    );
  });
  it("the world sample is core language, not engine-only", () => {
    expect(isEngineOnlyScript(worldScript)).toBe(false);
    expect(
      isEngineOnlyScript(
        script(
          every(5, "seconds", [broadcast(fmt("t=", worldTime(world("world"))))]),
          onJoin([setBlockAt(location(num(1), num(2), num(3)), item("stone"))]),
        ),
      ),
    ).toBe(false);
  });
});

describe("player state and effects (phase 19)", () => {
  it("state expressions in value position", () => {
    expect(
      emit(
        script(
          onJoin([
            set(localVar("h"), healthOf(player())),
            set(localVar("m"), maxHealthOf(player())),
            set(localVar("f"), foodLevelOf(player())),
            set(localVar("s"), saturationOf(player())),
            set(localVar("g"), gameModeOf(player())),
            set(localVar("x"), experienceOf(player())),
            set(localVar("l"), levelOf(player())),
            set(localVar("e"), lastSpawnedEntity()),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        "    set {_h} to health of player\n" +
        "    set {_m} to max health of player\n" +
        "    set {_f} to food level of player\n" +
        "    set {_s} to saturation of player\n" +
        "    set {_g} to gamemode of player\n" +
        "    set {_x} to experience of player\n" +
        "    set {_l} to level of player\n" +
        "    set {_e} to last spawned entity\n",
    );
  });
  it("state expressions interpolate into texts", () => {
    expect(
      emit(
        script(onJoin([broadcast(fmt("hp=", healthOf(player()), " gm=", gameModeOf(player())))])),
      ),
    ).toBe('on join:\n    broadcast "hp=%health of player% gm=%gamemode of player%"\n');
  });
  it("gamemode comparisons use the bare literal", () => {
    expect(
      emit(
        script(
          onJoin([
            ifElse(equals(gameModeOf(player()), gameModeType("creative")), [broadcast(str("c"))]),
          ]),
        ),
      ),
    ).toBe('on join:\n    if gamemode of player is creative:\n        broadcast "c"\n');
  });
  it("state set statements and heal", () => {
    expect(
      emit(
        script(
          onJoin([
            setHealth(player(), num(6)),
            setMaxHealth(player(), num(15)),
            setFoodLevel(player(), num(4)),
            setSaturation(player(), num(2.5)),
            setGameMode(player(), "creative"),
            setExperience(player(), num(50)),
            setLevel(player(), num(2)),
            heal(player()),
            heal(player(), num(2)),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        "    set health of player to 6\n" +
        "    set max health of player to 15\n" +
        "    set food level of player to 4\n" +
        "    set saturation of player to 2.5\n" +
        "    set gamemode of player to creative\n" +
        "    set experience of player to 50\n" +
        "    set level of player to 2\n" +
        "    heal player\n" +
        "    heal player by 2\n",
    );
  });
  it("generic add / remove changers over state expressions", () => {
    expect(
      emit(
        script(
          onJoin([
            addTo(experienceOf(player()), num(41)),
            addTo(healthOf(victim()), num(1)),
            removeFrom(foodLevelOf(player()), num(3)),
            removeFrom(levelOf(player()), num(1)),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        "    add 41 to experience of player\n" +
        "    add 1 to health of victim\n" +
        "    remove 3 from food level of player\n" +
        "    remove 1 from level of player\n",
    );
  });
  it("potion apply and remove forms", () => {
    expect(
      emit(
        script(
          onJoin([
            applyPotion(player(), "speed"),
            applyPotion(player(), "regeneration", { durationSeconds: 6 }),
            applyPotion(player(), "speed", { level: 2, durationSeconds: 10 }),
            applyPotion(player(), "instant health"),
            applyPotion(player(), "swiftness"),
            removePotion(player(), "poison"),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        "    apply speed to player\n" +
        "    apply regeneration to player for 6 seconds\n" +
        "    apply speed 2 to player for 10 seconds\n" +
        "    apply instant health to player\n" +
        "    apply swiftness to player\n" +
        "    remove poison from player\n",
    );
  });
  it("spawn, drop and sound effects", () => {
    expect(
      emit(
        script(
          onJoin([
            spawnEntity("zombie", locationOf(player())),
            spawnEntity("cow", locationOf(player()), 2),
            spawnEntity("cave spider", locationOf(player())),
            dropItem(withAmount(item("diamond"), num(1)), locationOf(player())),
            playSound("block.note_block.pling", locationOf(player())),
            playSound("entity.player.levelup", player()),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        "    spawn zombie at location of player\n" +
        "    spawn 2 of cow at location of player\n" +
        "    spawn cave spider at location of player\n" +
        "    drop 1 of diamond at location of player\n" +
        '    play sound "block.note_block.pling" at location of player\n' +
        '    play sound "entity.player.levelup" at player\n',
    );
  });
  it("api guards: gamemode, potion, spawn and sound validation", () => {
    expect(() => gameModeType("hardcore" as never)).toThrow(RangeError);
    expect(() => setGameMode(player(), "hardcore" as never)).toThrow(RangeError);
    expect(() => applyPotion(player(), "swiftnes")).toThrow(RangeError);
    expect(() => applyPotion(player(), "speed", { level: 0 })).toThrow(RangeError);
    expect(() => applyPotion(player(), "speed", { level: 1.5 })).toThrow(RangeError);
    expect(() => applyPotion(player(), "speed", { durationSeconds: 0 })).toThrow(RangeError);
    expect(() => applyPotion(player(), "speed", { durationSeconds: -3 })).toThrow(RangeError);
    expect(() => removePotion(player(), "glow")).toThrow(RangeError);
    expect(() => spawnEntity("zombie!", locationOf(player()))).toThrow(RangeError);
    expect(() => spawnEntity("zombie", locationOf(player()), 0)).toThrow(RangeError);
    expect(() => spawnEntity("zombie", locationOf(player()), 1.5)).toThrow(RangeError);
    expect(() => playSound("bad name", locationOf(player()))).toThrow(RangeError);
    expect(() => playSound("", locationOf(player()))).toThrow(RangeError);
    expect(() => addTo(variable("x"), num(1))).toThrow(RangeError);
    expect(() => removeFrom(saturationOf(player()), num(1))).toThrow(RangeError);
    // Potion names canonicalize (case and spacing).
    expect(emit(script(onJoin([applyPotion(player(), " Fire  Resistance ")])))).toBe(
      "on join:\n    apply fire resistance to player\n",
    );
  });
  it("the state sample is core language, not engine-only", () => {
    expect(isEngineOnlyScript(stateScript)).toBe(false);
  });
});

describe("display effects and boss bars (phase 21)", () => {
  it("title sends: full, untimed, stay-only and fade forms", () => {
    expect(
      emit(
        script(
          onJoin([
            sendTitle(player(), str("Hello"), {
              subtitle: str("World"),
              fadeIn: { amount: 1, unit: "seconds" },
              stay: { amount: 5, unit: "seconds" },
              fadeOut: { amount: 1, unit: "seconds" },
            }),
            sendTitle(player(), str("Plain")),
            sendTitle(player(), str("Stay"), { stay: { amount: 5, unit: "seconds" } }),
            sendTitle(player(), str("Fades"), {
              fadeIn: { amount: 10, unit: "ticks" },
              fadeOut: { amount: 2, unit: "seconds" },
            }),
            sendTitle(player(), str("Out"), { fadeOut: { amount: 2, unit: "seconds" } }),
            sendTitle(player(), str("Long"), { stay: { amount: 2, unit: "minutes" } }),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        '    send title "Hello" with subtitle "World" to player for 5 seconds with fadein 1 seconds and fade out 1 seconds\n' +
        '    send title "Plain" to player\n' +
        '    send title "Stay" to player for 5 seconds\n' +
        '    send title "Fades" to player with fadein 10 ticks and fade out 2 seconds\n' +
        '    send title "Out" to player with fade out 2 seconds\n' +
        '    send title "Long" to player for 2 minutes\n',
    );
  });
  it("subtitle-only sends, action bar, clear and reset", () => {
    expect(
      emit(
        script(
          onJoin([
            sendSubtitle(player(), str("Sub")),
            sendSubtitle(player(), str("Timed Sub"), { stay: { amount: 5, unit: "seconds" } }),
            sendActionBar(player(), str("Bar")),
            sendActionBar(player(), fmt("hp=", healthOf(player()))),
            clearTitle(player()),
            resetTitle(player()),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        '    send subtitle "Sub" to player\n' +
        '    send subtitle "Timed Sub" to player for 5 seconds\n' +
        '    send action bar "Bar" to player\n' +
        '    send action bar "hp=%health of player%" to player\n' +
        "    clear title of player\n" +
        "    reset title of player\n",
    );
  });
  it("title texts are any expression", () => {
    expect(
      emit(
        script(
          onJoin([sendTitle(player(), localVar("t")), sendTitle(player(), fmt("Hi ", player()))]),
        ),
      ),
    ).toBe(
      "on join:\n" + "    send title {_t} to player\n" + '    send title "Hi %player%" to player\n',
    );
  });
  it("boss bar create forms", () => {
    expect(
      emit(
        script(
          onJoin([
            set(localVar("a"), bossBar()),
            set(localVar("b"), bossBar({ color: "red" })),
            set(localVar("c"), bossBar({ title: str("T") })),
            set(localVar("d"), bossBar({ title: str("T"), color: "blue" })),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        "    set {_a} to a boss bar\n" +
        "    set {_b} to a red boss bar\n" +
        '    set {_c} to a bossbar with title "T"\n' +
        '    set {_d} to a blue bossbar with title "T"\n',
    );
  });
  it("boss bar property writes, viewers and reads", () => {
    expect(
      emit(
        script(
          onJoin([
            setBossBarTitle(variable("bar"), str("New")),
            setBossBarColor(variable("bar"), "blue"),
            setBossBarProgress(variable("bar"), num(0.5)),
            addBossBarViewer(variable("bar"), player()),
            removeBossBarViewer(variable("bar"), player()),
            broadcast(
              fmt("t=", bossBarTitleOf(variable("bar")), " p=", bossBarProgressOf(variable("bar"))),
            ),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        '    set title of {bar} to "New"\n' +
        "    set color of {bar} to blue\n" +
        "    set progress of {bar} to 0.5\n" +
        "    add player to viewers of {bar}\n" +
        "    remove player from viewers of {bar}\n" +
        '    broadcast "t=%title of {bar}% p=%progress of {bar}%"\n',
    );
  });
  it("api guards: title timings and boss bar colors", () => {
    expect(() => sendTitle(player(), str("x"), { stay: { amount: -1, unit: "seconds" } })).toThrow(
      RangeError,
    );
    expect(() =>
      sendTitle(player(), str("x"), { fadeIn: { amount: Number.NaN, unit: "seconds" } }),
    ).toThrow(RangeError);
    expect(() =>
      sendTitle(player(), str("x"), { fadeOut: { amount: 1, unit: "fortnights" as never } }),
    ).toThrow(RangeError);
    expect(() => sendSubtitle(player(), str("x"), { stay: { amount: -2, unit: "ticks" } })).toThrow(
      RangeError,
    );
    expect(() => bossBar({ color: "orange" as never })).toThrow(RangeError);
    expect(() => setBossBarColor(variable("bar"), "black" as never)).toThrow(RangeError);
    // Zero-length timings are valid (an instant fade).
    expect(
      emit(
        script(onJoin([sendTitle(player(), str("x"), { fadeIn: { amount: 0, unit: "ticks" } })])),
      ),
    ).toBe('on join:\n    send title "x" to player with fadein 0 ticks\n');
  });
  it("the display sample is core language, not engine-only", () => {
    expect(isEngineOnlyScript(displayScript)).toBe(false);
  });
});

describe("keyed boss bars, styles, flags and sections (phase 24)", () => {
  it("keyed create forms", () => {
    expect(
      emit(
        script(
          onJoin([
            set(localVar("a"), keyedBossBar(str("ex:a"))),
            set(localVar("b"), keyedBossBar(str("ex:b"), { color: "purple" })),
            set(localVar("c"), keyedBossBar(str("ex:c"), { title: str("T") })),
            set(localVar("d"), keyedBossBar(str("ex:d"), { title: str("T"), color: "red" })),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        '    set {_a} to a keyed boss bar with key "ex:a"\n' +
        '    set {_b} to a keyed purple boss bar with key "ex:b"\n' +
        '    set {_c} to a keyed boss bar with key "ex:c" with title "T"\n' +
        '    set {_d} to a keyed red bossbar with key "ex:d" with title "T"\n',
    );
  });
  it("fetch, key and style reads", () => {
    expect(
      emit(
        script(
          onJoin([
            set(localVar("f"), keyedBossBarOf(str("ex:a"))),
            broadcast(
              fmt("k=", bossBarKeyOf(variable("bar")), " s=", bossBarStyleOf(variable("bar"))),
            ),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        '    set {_f} to boss bar with key "ex:a"\n' +
        '    broadcast "k=%boss bar key of {bar}% s=%style of {bar}%"\n',
    );
  });
  it("delete, style and flag statements", () => {
    expect(
      emit(
        script(
          onJoin([
            deleteKeyedBossBar(str("ex:a")),
            setBossBarStyle(variable("bar"), "6 notches"),
            setBossBarStyle(variable("bar"), "solid"),
            setBossBarFlag(variable("bar"), "darkenSky", true),
            setBossBarFlag(variable("bar"), "createFog", false),
            setBossBarFlag(variable("bar"), "playBossMusic", true),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        '    delete boss bar with key "ex:a"\n' +
        "    set style of {bar} to 6 notches\n" +
        "    set style of {bar} to solid\n" +
        "    make {bar} darken the sky\n" +
        "    make {bar} no longer create fog\n" +
        "    make {bar} play boss music\n",
    );
  });
  it("flag conditions, positive and negated", () => {
    expect(
      emit(
        script(
          onJoin([
            ifElse(bossBarDarkensSky(variable("bar")), [broadcast(str("sky"))]),
            ifElse(not(bossBarCreatesFog(variable("bar"))), [broadcast(str("nofog"))]),
            ifElse(bossBarPlaysBossMusic(variable("bar")), [broadcast(str("music"))]),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        "    if {bar} darkens the sky:\n" +
        '        broadcast "sky"\n' +
        "    if {bar} does not create fog:\n" +
        '        broadcast "nofog"\n' +
        "    if {bar} plays boss music:\n" +
        '        broadcast "music"\n',
    );
  });
  it("section creation forms", () => {
    expect(
      emit(
        script(
          onJoin([
            createBossBarSection(localVar("a"), [
              setBossBarTitle(eventBossBar(), str("Sec")),
              setBossBarProgress(eventBossBar(), num(0.5)),
            ]),
            createBossBarSection(localVar("b"), [setBossBarTitle(eventBossBar(), str("Keyed"))], {
              key: str("ex:k"),
            }),
            createBossBarSection(
              localVar("c"),
              [setBossBarFlag(eventBossBar(), "createFog", true)],
              { key: str("ex:c"), color: "red" },
            ),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        "    set {_a} to a boss bar:\n" +
        '        set title of event-bossbar to "Sec"\n' +
        "        set progress of event-bossbar to 0.5\n" +
        '    set {_b} to a keyed boss bar with key "ex:k":\n' +
        '        set title of event-bossbar to "Keyed"\n' +
        '    set {_c} to a keyed red boss bar with key "ex:c":\n' +
        "        make event-bossbar create fog\n",
    );
  });
  it("api guards: keyed colors, styles and flags", () => {
    expect(() => keyedBossBar(str("ex:a"), { color: "orange" as never })).toThrow(RangeError);
    expect(() => createBossBarSection(localVar("a"), [], { color: "black" as never })).toThrow(
      RangeError,
    );
    expect(() => setBossBarStyle(variable("bar"), "7 notches" as never)).toThrow(RangeError);
    expect(() => setBossBarFlag(variable("bar"), "glow" as never, true)).toThrow(RangeError);
  });
  it("the bossbar sample matches the golden fixture", () => {
    expect(emit(bossbarScript)).toBe(fixture("bossbar.sk"));
  });
  it("the bossbar sample is core language, not engine-only", () => {
    expect(isEngineOnlyScript(bossbarScript)).toBe(false);
  });
});

describe("timespans (phase 23)", () => {
  it("timespan literals of every unit in value position", () => {
    expect(
      emit(
        script(
          onJoin([
            set(variable("a"), timespan(5, "ticks")),
            set(variable("b"), timespan(2.5, "seconds")),
            set(variable("c"), timespan(3, "minutes")),
            set(variable("d"), timespan(1, "hours")),
            set(variable("e"), timespan(2, "days")),
            set(variable("f"), timespan(1, "weeks")),
            set(variable("g"), timespan(2, "months")),
            set(variable("h"), timespan(1, "years")),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        "    set {a} to 5 ticks\n" +
        "    set {b} to 2.5 seconds\n" +
        "    set {c} to 3 minutes\n" +
        "    set {d} to 1 hours\n" +
        "    set {e} to 2 days\n" +
        "    set {f} to 1 weeks\n" +
        "    set {g} to 2 months\n" +
        "    set {h} to 1 years\n",
    );
  });
  it("waitFor, the fishing expressions and their setters", () => {
    expect(
      emit(
        script(
          onJoin([set(localVar("t"), timespan(2, "seconds")), waitFor(localVar("t"))]),
          onFishCast([
            setFishingWaitTime("min", timespan(5, "seconds")),
            setFishingWaitTime("max", localVar("t")),
            setFishingBiteTime(localVar("t")),
            setFishingApproachAngle("max", num(90)),
            set(variable("x"), fishingWaitTime("max")),
            set(variable("y"), fishingBiteTime()),
            set(variable("z"), fishingApproachAngle("min")),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        "    set {_t} to 2 seconds\n" +
        "    wait {_t}\n" +
        "\n" +
        "on fishing line cast:\n" +
        "    set min fishing wait time to 5 seconds\n" +
        "    set max fishing wait time to {_t}\n" +
        "    set fishing bite time to {_t}\n" +
        "    set max fishing approach angle to 90\n" +
        "    set {x} to max fishing wait time\n" +
        "    set {y} to fishing bite time\n" +
        "    set {z} to min fishing approach angle\n",
    );
  });
  it("title timings accept expressions and the extended literal units", () => {
    expect(
      emit(
        script(
          onJoin([
            sendTitle(player(), str("x"), {
              fadeIn: timespan(1, "seconds"),
              stay: { amount: 2, unit: "hours" },
            }),
          ]),
        ),
      ),
    ).toBe('on join:\n    send title "x" to player for 2 hours with fadein 1 seconds\n');
  });
  it("the remove statement on a variable", () => {
    expect(
      emit(
        script(
          onJoin([
            set(localVar("t"), timespan(5, "seconds")),
            remove(localVar("t"), timespan(1, "seconds")),
          ]),
        ),
      ),
    ).toBe("on join:\n    set {_t} to 5 seconds\n    remove 1 seconds from {_t}\n");
  });
  it("api guards: timespan literals and fishing bounds", () => {
    expect(() => timespan(-1, "seconds")).toThrow(RangeError);
    expect(() => timespan(Number.NaN, "seconds")).toThrow(RangeError);
    expect(() => timespan(1, "fortnights" as never)).toThrow(RangeError);
    expect(() => fishingWaitTime("middle" as never)).toThrow(RangeError);
    expect(() => fishingApproachAngle("middle" as never)).toThrow(RangeError);
    expect(() => setFishingWaitTime("middle" as never, timespan(1, "seconds"))).toThrow(RangeError);
    expect(() => setFishingApproachAngle("middle" as never, num(1))).toThrow(RangeError);
    expect(() => param("t", "timespan")).not.toThrow();
    expect(() => param("ts", "timespans")).not.toThrow();
  });
  it("the timespan sample is core language, not engine-only", () => {
    expect(isEngineOnlyScript(timespanScript)).toBe(false);
  });
  it("date expressions emit the probed forms (feedback C3)", () => {
    expect(
      emit(
        script(
          onJoin([
            set(localVar("x"), now()),
            set(localVar("u"), unixTimestamp(localVar("x"))),
            set(localVar("d"), dateFromUnix(localVar("u"))),
            set(localVar("g"), differenceBetween(localVar("d"), localVar("x"))),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n    set {_x} to now\n    set {_u} to unix timestamp of {_x}\n    set {_d} to unix date of {_u}\n    set {_g} to difference between {_d} and {_x}\n",
    );
  });
  it("api guards: date function parameter types (feedback C3)", () => {
    expect(() => param("d", "date")).not.toThrow();
    expect(() => param("ds", "dates")).not.toThrow();
  });
  it("the time sample is core language, not engine-only", () => {
    expect(isEngineOnlyScript(timeScript)).toBe(false);
  });
});

describe("math functions (phase 29)", () => {
  it("emit as Skript's built-in function calls", () => {
    expect(
      emit(
        script(
          onJoin([
            send(
              player(),
              fmt(
                "f=",
                floor(num(2.5)),
                ", c=",
                ceil(num(2.5)),
                ", r=",
                round(num(-2.5)),
                ", r2=",
                round(num(2.675), num(2)),
                ", a=",
                abs(num(-0.5)),
                ", s=",
                sqrt(num(16)),
                ", lo=",
                min(num(3), num(1), num(2)),
                ", hi=",
                max(num(3)),
              ),
            ),
          ]),
        ),
      ),
    ).toBe(
      'on join:\n    send "f=%floor(2.5)%, c=%ceil(2.5)%, r=%round(-2.5)%, r2=%round(2.675, 2)%, a=%abs(-0.5)%, s=%sqrt(16)%, lo=%min(3, 1, 2)%, hi=%max(3)%" to player\n',
    );
  });
  it("nest inside arithmetic and other math calls", () => {
    expect(
      emit(script(onJoin([send(player(), fmt("v=", plus(floor(sqrt(num(10))), num(1))))]))),
    ).toBe('on join:\n    send "v=%(floor(sqrt(10)) + 1)%" to player\n');
  });
  it("min and max reject zero arguments, as Skript's parser does", () => {
    expect(() => min()).toThrow(RangeError);
    expect(() => max()).toThrow(RangeError);
  });
  it("the math sample is core language, not engine-only", () => {
    expect(isEngineOnlyScript(mathScript)).toBe(false);
  });
});

describe("GUI slice 2: drags, slot add/remove, enchantments (phase 28)", () => {
  it("gui2", () => {
    expect(emit(gui2Script)).toBe(fixture("gui2.sk"));
  });

  it("drag event header, slot loop and summary values", () => {
    expect(
      emit(
        script(
          onInventoryDrag([
            loopList(draggedSlots(), [broadcast(fmt("dragged ", slotIndexOf(loopValue())))]),
            broadcast(fmt("n=", listSize(draggedSlots()), " item=", eventItem())),
          ]),
        ),
      ),
    ).toBe(
      "on inventory drag:\n" +
        "    loop event-slots:\n" +
        '        broadcast "dragged %index of loop-value%"\n' +
        '    broadcast "n=%size of event-slots% item=%event-item%"\n',
    );
  });

  it("click type in click events", () => {
    expect(emit(script(onInventoryClick([broadcast(fmt("ct=", clickedClickType()))])))).toBe(
      'on inventory click:\n    broadcast "ct=%click type%"\n',
    );
  });

  it("slot and inventory add/remove forms", () => {
    expect(
      emit(
        script(
          command("x", null, [
            addToSlot(player(), num(3), withAmount(item("stone"), num(5))),
            removeFromSlot(player(), num(3), item("stone")),
            addToInventory(player(), item("stone")),
            removeFromInventory(player(), withAmount(item("stone"), num(2))),
          ]),
        ),
      ),
    ).toBe(
      "command /x:\n" +
        "    trigger:\n" +
        "        add 5 of stone to slot 3 of player\n" +
        "        remove stone from slot 3 of player\n" +
        "        add stone to player\n" +
        "        remove 2 of stone from player\n",
    );
  });

  it("enchantment literals, the enchant effect and the reads", () => {
    expect(
      emit(
        script(
          command("x", null, [
            set(localVar("a"), withEnchantment(item("diamond sword"), "sharpness", 5)),
            set(
              localVar("b"),
              withEnchantment(withName(item("diamond sword"), str("X")), "sharpness", 5),
            ),
            enchantItem(localVar("a"), "unbreaking", 3),
            enchantSlot(player(), num(4), "power", 2),
            broadcast(
              fmt(
                enchantmentLevelOf(localVar("a"), "sharpness"),
                " ",
                enchantmentsOf(localVar("a")),
              ),
            ),
          ]),
        ),
      ),
    ).toBe(
      "command /x:\n" +
        "    trigger:\n" +
        "        set {_a} to diamond sword of sharpness 5\n" +
        // The enchantment suffix precedes the name suffix in
        // the original's literal order (probed); the reverse
        // order parses but evaluates to no value.
        '        set {_b} to diamond sword of sharpness 5 named "X"\n' +
        "        enchant {_a} with unbreaking 3\n" +
        "        enchant slot 4 of player with power 2\n" +
        '        broadcast "%sharpness level of {_a}% %enchantments of {_a}%"\n',
    );
  });

  it("build errors mirror the original's load errors", () => {
    // The number-as-item call is deliberately unbranded (widened
    // to a plain Expr): since the T1 rollout the item slot rejects
    // a NumExpr at the type level, and this case pins the emit-time
    // rejection for callers that bypass the types.
    expect(() =>
      emit(script(command("x", null, [addToSlot(player(), num(1), num(3) as Expr)]))),
    ).toThrow(/neither an item type nor an item stack/);
    expect(() =>
      emit(
        script(
          command("x", null, [set(localVar("a"), withEnchantment(localVar("a"), "sharpness", 5))]),
        ),
      ),
    ).toThrow(/item literal base/);
    expect(() =>
      emit(
        script(
          command("x", null, [set(localVar("a"), withEnchantment(item("stone"), "shrpness", 5))]),
        ),
      ),
    ).toThrow(/invalid enchantment name/);
    expect(() => enchantItem(localVar("a"), "sharpness", -1)).toThrow(RangeError);
    expect(() => enchantItem(localVar("a"), "sharpness", 2.5)).toThrow(RangeError);
  });

  it("the GUI slice 2 sample is core language, not engine-only", () => {
    expect(isEngineOnlyScript(gui2Script)).toBe(false);
    expect(isEngineOnlyScript(script(onInventoryDrag([broadcast(str("x"))])))).toBe(false);
  });
});

describe("inventory operations (feedback lane D)", () => {
  const y = [broadcast(str("y"))];
  const n = [broadcast(str("n"))];
  it("the core sample is core language, not engine-only", () => {
    expect(isEngineOnlyScript(inventoryScript)).toBe(false);
    expect(isEngineOnlyScript(giveoverflowScript)).toBe(false);
  });
  it("has emits for player and inventory targets, with the native negation", () => {
    expect(
      emit(script(onJoin([ifElse(hasItem(player(), withAmount(item("diamond"), num(3))), y, n)]))),
    ).toBe(
      'on join:\n    if player has 3 of diamond:\n        broadcast "y"\n    else:\n        broadcast "n"\n',
    );
    expect(
      emit(script(onJoin([ifElse(hasItem(currentInventoryOf(player()), item("diamond")), y)]))),
    ).toBe('on join:\n    if player\'s current inventory has diamond:\n        broadcast "y"\n');
    expect(emit(script(onJoin([ifElse(not(hasItem(player(), item("diamond"))), y)])))).toBe(
      'on join:\n    if player does not have diamond:\n        broadcast "y"\n',
    );
  });
  it("count emits in value position and inside strings", () => {
    expect(
      emit(script(onJoin([broadcast(fmt("n=", itemCountIn(player(), item("diamond"))))]))),
    ).toBe('on join:\n    broadcast "n=%amount of diamond in player%"\n');
  });
  it("remove and remove-all emit; remove-all rejects a counted pattern", () => {
    expect(emit(script(onJoin([removeItem(player(), withAmount(item("diamond"), num(2)))])))).toBe(
      "on join:\n    remove 2 of diamond from player\n",
    );
    expect(emit(script(onJoin([removeAllItems(player(), item("diamond"))])))).toBe(
      "on join:\n    remove all diamond from player\n",
    );
    expect(() => removeAllItems(player(), withAmount(item("diamond"), num(2)))).toThrow(RangeError);
  });
  it("can hold emits with the probed native negation, and both conditions head while loops", () => {
    expect(emit(script(onJoin([ifElse(canHoldItem(player(), item("diamond")), y, n)])))).toBe(
      'on join:\n    if player can hold diamond:\n        broadcast "y"\n    else:\n        broadcast "n"\n',
    );
    expect(emit(script(onJoin([ifElse(not(canHoldItem(player(), item("diamond"))), y)])))).toBe(
      'on join:\n    if player can\'t hold diamond:\n        broadcast "y"\n',
    );
    expect(
      emit(script(onJoin([whileLoop(hasItem(player(), item("diamond")), [broadcast(str("x"))])]))),
    ).toBe('on join:\n    while player has diamond:\n        broadcast "x"\n');
    expect(emit(script(onJoin([whileLoop(not(canHoldItem(player(), item("diamond"))), y)])))).toBe(
      'on join:\n    while player can\'t hold diamond:\n        broadcast "y"\n',
    );
  });
  it("freeSpaceFor is engine-only: no .sk form, IR only", () => {
    expect(isEngineOnlyScript(invspaceScript)).toBe(true);
    expect(() => emit(invspaceScript)).toThrow(/engine-only/);
    expect(() =>
      emit(script(onJoin([broadcast(fmt("s=", freeSpaceFor(player(), item("diamond"))))]))),
    ).toThrow(/engine-only/);
  });
});
