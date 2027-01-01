import type {
  Cond,
  Expr,
  PlayerExpr,
  PlayerExprInput,
  Stmt,
  TextExpr,
  TopLevel,
  VariableExpr,
} from "../ast.js";
import { equals } from "../builder.js";
import { requireOwnPlayer } from "../callbacks.js";
import { and, not } from "../features/conditions/api.js";
import { ifElse, stopIf, unless, when } from "../features/control/api.js";
import {
  asPlayer,
  asText,
  call,
  callStmt,
  defineFunction,
  param,
  returnValue,
} from "../features/functions/api.js";
import { canHoldItem, chestInventory } from "../features/inventories/api.js";
import { giveItem, uuidOf } from "../features/items/api.js";
import { min, plus } from "../features/math/api.js";
import { fmt, str } from "../features/values/api.js";
import { deleteVar, isSet, localVar, set, variable } from "../features/variables/api.js";
import { locationOf } from "../features/world/api.js";
import { amountIn, dropInStacks, givenItem, requireReadyItem } from "./reward.js";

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

/**
 * The stage as it is written, or what it should have been. As a part of
 * `stages` the latter gives an error at the mistake, with the names there
 * are; an intersection of the two would only say "never".
 */
type CheckedStage<Stage, Name extends string> =
  Stage extends QuestStage<Name>
    ? [Exclude<keyof Stage, keyof QuestStage>] extends [never]
      ? Stage
      : QuestStage<Name>
    : QuestStage<Name>;

export interface QuestOptions<S extends Record<string, QuestStage>> {
  /** The name players see. */
  title: string;
  /** The stage `start()` enters. */
  first: Key<NoInfer<S>>;
  /** Every stage by name. Names are what is saved for a player: see `renamed`. */
  stages: { readonly [K in keyof S]: CheckedStage<S[K], Key<NoInfer<S>>> };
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
  /**
   * One value for each stage, as pairs of a condition and its value, of
   * which at most one condition holds. `open` of an NPC takes them. A
   * stage that is left out is a type error.
   */
  byStage<const T>(
    player: PlayerExprInput,
    values: Readonly<Record<"notStarted" | Key<S> | "done", T>>,
  ): readonly (readonly [Cond, T])[];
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
/** The key of byStage() for players outside the quest. No stage can have this name: see NAME. */
const NOT_STARTED = "notStarted";
/** The parameter of every function that holds the player. */
const PLAYER = "p";
/** As many slots as a player has, without anything in them. */
const EMPTY = chestInventory(4);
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
  // With old names, a function translates them.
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
    const items: Stmt[] = [];
    const fits = localVar("quest_fits");
    const paid = requireOwnPlayer(`quest "${id}": reward`, reward(p)).map((stmt, i, all): Stmt => {
      const value = givenItem(stmt, PLAYER);
      if (value === null) return stmt;
      requireReadyItem(id, value, all.slice(0, i), PLAYER);
      const local = localVar(`quest_item${i + 1}`);
      // What not even an empty inventory holds is no item, or too many:
      // waiting for room would never end.
      items.push(
        set(local, value),
        when(canHoldItem(EMPTY, local), unless(canHoldItem(p, local), set(fits, false))),
      );
      // Several items can each fit on their own but not together. Skript
      // destroys what does not fit, so it goes to the player's feet.
      return ifElse(
        canHoldItem(p, local),
        [giveItem(p, local)],
        dropInStacks(local, amountIn(value), locationOf(p)),
      );
    });
    const pay = [set(stageOf(p), DONE), deleteVar(countOf(p)), ...paid];
    if (items.length === 0) return pay;
    return [
      set(fits, true),
      ...items,
      ifElse(
        equals(fits, true),
        pay,
        noRoom === undefined ? undefined : requireOwnPlayer(`quest "${id}": noRoom`, noRoom(p)),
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
        requireOwnPlayer(`quest "${id}": onStage`, onStage(p, asText(localVar("goal")))),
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

  const notStarted = (player: PlayerExprInput): Cond => not(isSet(stageOf(player)));

  return {
    id,
    title,
    definitions,
    is: (player, stage) => is(player, stage === DONE ? stage : requireStage(stage)),
    notStarted,
    byStage: <const T>(player: PlayerExprInput, values: Readonly<Record<string, T>>) => {
      for (const stage of [NOT_STARTED, ...Object.keys(stages), DONE]) {
        if (!Object.hasOwn(values, stage)) {
          throw new RangeError(`quest "${id}": byStage has no value for "${stage}"`);
        }
      }
      return Object.entries(values).map(([stage, value]): readonly [Cond, T] => [
        stage === NOT_STARTED
          ? notStarted(player)
          : is(player, stage === DONE ? stage : requireStage(stage)),
        value,
      ]);
    },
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
