import type {
  Cond,
  Expr,
  ItemExpr,
  LocalVariableExpr,
  PlayerExpr,
  PlayerExprInput,
  Stmt,
  TextExpr,
  TopLevel,
  VariableExpr,
} from "../ast.js";
import { equals } from "../builder.js";
import { and, not } from "../features/conditions/api.js";
import { ifElse, stopIf, unless, when } from "../features/control/api.js";
import { dropItem } from "../features/entities/api.js";
import {
  asPlayer,
  asText,
  call,
  callStmt,
  defineFunction,
  param,
  returnValue,
} from "../features/functions/api.js";
import { canHoldItem } from "../features/inventories/api.js";
import { giveItem, uuidOf, withAmount } from "../features/items/api.js";
import { min, plus } from "../features/math/api.js";
import { fmt, item, str } from "../features/values/api.js";
import { deleteVar, isSet, localVar, set, variable } from "../features/variables/api.js";
import { locationOf } from "../features/world/api.js";

type Key<T> = Extract<keyof T, string>;

/** One stage of a quest. */
export interface QuestStage<Next extends string = string> {
  /** What the player has to do, as shown by `goal()`. */
  goal: string;
  /** How often `progress()` has to count before the quest moves on. */
  count?: number;
  /** The stage that follows; `"done"` finishes the quest. */
  next: Next | "done";
}

/** The stages with a `count`: the only ones `progress()` accepts. */
type CountedStage<S> = { [K in Key<S>]: S[K] extends { count: number } ? K : never }[Key<S>];

export interface QuestOptions<S extends Record<string, QuestStage>> {
  /** The name players see. */
  title: string;
  /** The stage `start()` enters. */
  first: Key<NoInfer<S>>;
  /** Every stage by name. Names are what is saved for a player: see `renamed`. */
  stages: S & { [K in keyof S]: QuestStage<Key<NoInfer<S>>> };
  /**
   * Runs once, when the quest is finished. Items given to the player here
   * (`give` and `giveItem`, not inside another statement) are worked out
   * and checked first: without room for them the player stays in the last
   * stage and `noRoom` runs.
   */
  reward: (player: PlayerExpr) => readonly Stmt[];
  /** Runs instead of `reward` while the items do not fit. */
  noRoom?: (player: PlayerExpr) => readonly Stmt[];
  /** Runs on every stage the quest enters, with the text of its goal. */
  onStage?: (player: PlayerExpr, goal: TextExpr) => readonly Stmt[];
  /** Stage names of earlier versions, and the stage each one is now. */
  renamed?: Readonly<Record<string, Key<NoInfer<S>>>>;
}

/** A quest: the definitions to put in one script, and statements and conditions for any script. */
export interface Quest<S> {
  readonly id: string;
  readonly title: string;
  /** Put these in exactly one `script(...)`. */
  readonly definitions: readonly TopLevel[];
  /** The player is in this stage, or has finished (`"done"`). */
  is(player: PlayerExprInput, stage: Key<S> | "done"): Cond;
  /** The player never started the quest. */
  notStarted(player: PlayerExprInput): Cond;
  /** The goal of the current stage, with the count if it has one; no value outside a stage. */
  goal(player: PlayerExprInput): TextExpr;
  /** Start the quest; nothing happens when it was started before. */
  start(player: PlayerExprInput): Stmt;
  /** Leave the stage `from`, whatever its count; nothing happens in any other stage. */
  advance(player: PlayerExprInput, from: Key<S>): Stmt;
  /** Count towards a stage and leave it once its count is reached; nothing happens in any other stage. */
  progress(player: PlayerExprInput, stage: CountedStage<S>, by?: number): Stmt;
  /** Forget everything about the player, so that the quest can be started again. */
  reset(player: PlayerExprInput): Stmt;
}

const DONE = "done";
/** The parameter of every function that holds the player. */
const PLAYER = "p";
/** Text equality and variable names ignore case, so names that differ only by case would be one. */
const NAME = /^[a-z][a-z0-9_]*$/;

function requireWholeNumber(value: number, what: string): number {
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new RangeError(`${what} must be a whole number of at least 1, not ${String(value)}`);
  }
  return value;
}

/** Check what the types cannot see: stages read from a file, and how they hang together. */
function requireStages(
  id: string,
  first: string,
  stages: Readonly<Record<string, QuestStage>>,
  renamed: Readonly<Record<string, string>>,
): void {
  const fail = (message: string): never => {
    throw new RangeError(`quest "${id}": ${message}`);
  };
  const stageOf = (name: string, where: string): QuestStage =>
    Object.hasOwn(stages, name)
      ? (stages[name] as QuestStage)
      : fail(`${where} names "${name}", which is not a stage`);

  for (const [name, stage] of Object.entries(stages)) {
    if (!NAME.test(name) || name === DONE) fail(`invalid stage name "${name}"`);
    if (stage.count !== undefined) requireWholeNumber(stage.count, `quest "${id}": count`);
    if (stage.next !== DONE) stageOf(stage.next, `the stage "${name}"`);
  }
  const seen = new Set<string>();
  for (let name = first; name !== DONE; name = stageOf(name, "first").next) {
    if (seen.has(name)) fail(`the stages lead back to "${name}" and never to "${DONE}"`);
    seen.add(name);
  }
  for (const name of Object.keys(stages)) {
    if (!seen.has(name)) fail(`no stage leads to "${name}"`);
  }
  for (const [old, now] of Object.entries(renamed)) {
    if (!NAME.test(old) || old === DONE || Object.hasOwn(stages, old)) {
      fail(`renamed: "${old}" must be a name that is no longer a stage`);
    }
    stageOf(now, "renamed");
  }
}

/** The callbacks run in functions, where Skript rejects `player` and the engine has no value for it. */
function requireOwnPlayer(id: string, option: string, body: readonly Stmt[]): readonly Stmt[] {
  for (const { kind } of nodesOf(body)) {
    if (kind === "player" || kind === "eventPlayer") {
      throw new RangeError(
        `quest "${id}": ${option} must use the player it is given, not ${kind}()`,
      );
    }
  }
  return body;
}

/**
 * Define a quest: stages a player goes through once, in order, and a
 * reward at the end. The state is kept per player in ordinary variables,
 * so it survives reloads and restarts, in both runtimes.
 *
 * Every step is a function of the script: it does something only in the
 * stage it is meant for, and saves the new stage before anything else.
 * That is why repeating a step, or taking it late, never moves a player
 * back and never pays a reward twice.
 */
export function defineQuest<const S extends Record<string, QuestStage>>(
  id: string,
  options: QuestOptions<S>,
): Quest<S> {
  if (!NAME.test(id)) throw new RangeError(`invalid quest id "${id}"`);
  const { title, first, reward, noRoom, onStage } = options;
  const stages: Readonly<Record<string, QuestStage>> = options.stages;
  const renamed: Readonly<Record<string, string>> = options.renamed ?? {};
  requireStages(id, first, stages, renamed);

  // By UUID in both runtimes, whatever key Skript is set to use for a player.
  const stageOf = (p: PlayerExprInput): VariableExpr => variable(`quest_${id}`, uuidOf(p));
  const countOf = (p: PlayerExprInput): VariableExpr => variable(`questcount_${id}`, uuidOf(p));
  // With old names, a function translates them: the condition stays one
  // comparison, as whileLoop() needs it.
  const translates = Object.keys(renamed).length > 0;
  const is = (p: PlayerExprInput, stage: string): Cond =>
    equals(translates ? call(name("stage"), p) : stageOf(p), stage);

  // --- the functions ------------------------------------------------------

  const p = asPlayer(localVar(PLAYER));
  const name = (verb: string): string => `quest_${id}_${verb}`;
  /** Nothing can happen without a player, for example when a skeleton made the kill. */
  const prepare: readonly Stmt[] = [
    stopIf(not(isSet(p))),
    ...Object.entries(renamed).map(([old, now]) =>
      when(equals(stageOf(p), old), set(stageOf(p), now)),
    ),
  ];
  const enter = (stage: string): Stmt[] =>
    stage === DONE
      ? [callStmt(name("finish"), p)]
      : [
          set(stageOf(p), stage),
          set(countOf(p), 0),
          ...(onStage === undefined ? [] : [callStmt(name("entered"), p, call(name("goal"), p))]),
        ];

  const goalText = (stage: QuestStage): Expr =>
    stage.count === undefined
      ? str(stage.goal)
      : fmt(stage.goal, " (", plus(countOf(p), 0), `/${stage.count})`);

  /** The last step: the items have to fit, then the stage is saved, then the reward is paid. */
  const finish = (): Stmt[] => {
    const items: { local: LocalVariableExpr; value: ItemExpr }[] = [];
    const paid = requireOwnPlayer(id, "reward", reward(p)).map((stmt, i, all): Stmt => {
      const value = givenItem(stmt);
      if (value === null) return stmt;
      requireKnownItem(id, value, all.slice(0, i));
      const local = localVar(`quest_item${items.length + 1}`);
      items.push({ local, value });
      // Several items can each fit on their own but not together. Skript
      // destroys what does not fit, so it goes to the player's feet.
      return ifElse(canHoldItem(p, local), [giveItem(p, local)], [dropItem(local, locationOf(p))]);
    });
    const pay = [set(stageOf(p), DONE), deleteVar(countOf(p)), ...paid];
    if (items.length === 0) return pay;
    const fits = localVar("quest_fits");
    return [
      set(fits, true),
      ...items.flatMap(({ local, value }) => [
        set(local, value),
        unless(canHoldItem(p, local), set(fits, false)),
      ]),
      ifElse(
        equals(fits, true),
        pay,
        noRoom === undefined ? undefined : requireOwnPlayer(id, "noRoom", noRoom(p)),
      ),
    ];
  };

  const definitions: TopLevel[] = [
    defineFunction(name("goal"), [param(PLAYER, "player")], "text", [
      ...prepare,
      ...Object.entries(stages).map(([stage, def]) =>
        when(equals(stageOf(p), stage), returnValue(goalText(def))),
      ),
    ]),
    defineFunction(name("start"), [param(PLAYER, "player")], null, [
      stopIf(not(isSet(p))),
      unless(isSet(stageOf(p)), ...enter(first)),
    ]),
    defineFunction(name("advance"), [param(PLAYER, "player"), param("from", "text")], null, [
      ...prepare,
      ...Object.entries(stages).map(([stage, { next }]) =>
        when(and(equals(localVar("from"), stage), equals(stageOf(p), stage)), ...enter(next)),
      ),
    ]),
    defineFunction(name("finish"), [param(PLAYER, "player")], null, finish()),
    defineFunction(name("reset"), [param(PLAYER, "player")], null, [
      stopIf(not(isSet(p))),
      deleteVar(stageOf(p)),
      deleteVar(countOf(p)),
    ]),
  ];
  const counted = Object.entries(stages).flatMap(([stage, { count, next }]) =>
    count === undefined ? [] : [{ stage, count, next }],
  );
  if (counted.length > 0) {
    definitions.push(
      defineFunction(
        name("progress"),
        [param(PLAYER, "player"), param("stage", "text"), param("by", "number")],
        null,
        [
          ...prepare,
          ...counted.map(({ stage, count, next }) =>
            when(
              and(equals(localVar("stage"), stage), equals(stageOf(p), stage)),
              set(countOf(p), min(plus(countOf(p), localVar("by")), count)),
              // Also reached by later calls while the reward does not fit.
              when(equals(countOf(p), count), ...enter(next)),
            ),
          ),
        ],
      ),
    );
  }
  if (translates) {
    definitions.push(
      defineFunction(name("stage"), [param(PLAYER, "player")], "text", [
        ...prepare,
        returnValue(stageOf(p)),
      ]),
    );
  }
  if (onStage !== undefined) {
    definitions.push(
      defineFunction(
        name("entered"),
        [param(PLAYER, "player"), param("goal", "text")],
        null,
        requireOwnPlayer(id, "onStage", onStage(p, asText(localVar("goal")))),
      ),
    );
  }

  const requireStage = (stage: string, isCounted = false): string => {
    const known = isCounted ? counted.some((c) => c.stage === stage) : Object.hasOwn(stages, stage);
    if (known) return stage;
    throw new RangeError(
      `quest "${id}": "${stage}" is not a stage${isCounted ? " with a count" : ""}`,
    );
  };

  return {
    id,
    title,
    definitions,
    is: (player, stage) => is(player, stage === DONE ? stage : requireStage(stage)),
    notStarted: (player) => not(isSet(stageOf(player))),
    goal: (player) => asText(call(name("goal"), player)),
    start: (player) => callStmt(name("start"), player),
    advance: (player, from) => callStmt(name("advance"), player, requireStage(from)),
    progress: (player, stage, by = 1) =>
      callStmt(
        name("progress"),
        player,
        requireStage(stage, true),
        requireWholeNumber(by, `quest "${id}": progress`),
      ),
    reset: (player) => callStmt(name("reset"), player),
  };
}

const isLocal = (value: unknown, name?: string): boolean => {
  const { kind, name: actual } = value as { kind?: unknown; name?: unknown };
  return kind === "localVariable" && (name === undefined || actual === name);
};

/** The item a statement of the reward gives to the player of the quest, or null for any other statement. */
function givenItem(stmt: Stmt): ItemExpr | null {
  if ((stmt.kind !== "give" && stmt.kind !== "giveItem") || !isLocal(stmt.target, PLAYER)) {
    return null;
  }
  return stmt.kind === "give"
    ? withAmount(item(stmt.itemName), stmt.amount)
    : (stmt.item as ItemExpr);
}

/** The statements that change a variable, and so an item read from it. */
const WRITES: ReadonlySet<string> = new Set([
  "setVar",
  "addVar",
  "removeVar",
  "deleteVar",
  "listAdd",
  "listRemove",
  "setItemName",
  "setItemLore",
  "setItemAmount",
  "setItemTag",
  "enchantItem",
]);

/** The value and everything inside it that has a kind. */
function nodesOf(value: unknown): Readonly<Record<string, unknown>>[] {
  if (typeof value !== "object" || value === null) return [];
  const inner = Object.values(value).flatMap(nodesOf);
  return "kind" in value ? [value as Record<string, unknown>, ...inner] : inner;
}

/**
 * Items are worked out before the reward runs. One that the statements
 * before it make is not there yet: from a local variable, which only
 * they can set, or from a global one they change.
 */
function requireKnownItem(id: string, given: ItemExpr, before: readonly Stmt[]): void {
  const changed = new Set(
    nodesOf(before)
      .filter(({ kind }) => WRITES.has(kind as string))
      .map((stmt) => ((stmt.variable ?? stmt.target ?? stmt.list) as { name: string }).name),
  );
  for (const node of nodesOf(given)) {
    const isGlobal = node.kind === "variable" || node.kind === "variableList";
    if (
      (isLocal(node) && !isLocal(node, PLAYER)) ||
      (isGlobal && changed.has(node.name as string))
    ) {
      throw new RangeError(
        `quest "${id}": an item of the reward cannot come from a variable the reward sets; ` +
          "build it in place, for example with withName()",
      );
    }
  }
}
