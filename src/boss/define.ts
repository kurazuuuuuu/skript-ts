import type {
  Cond,
  EntityExpr,
  EntityExprInput,
  Expr,
  NumExpr,
  PlayerExpr,
  Stmt,
  TopLevel,
  VariableExpr,
} from "../ast.js";
import { equals } from "../builder.js";
import { requireOwnPlayer } from "../callbacks.js";
import { actor, defineActor, isActor, removeActor, summonActor } from "../features/actors/api.js";
import {
  addBossBarViewer,
  bossBar,
  removeBossBarViewer,
  setBossBarColor,
  setBossBarProgress,
  type BossBarColorName,
} from "../features/bossbars/api.js";
import {
  attacker,
  damageAmount,
  onDamage,
  onDeath,
  setDamage,
  victim,
} from "../features/combat-events/api.js";
import {
  and,
  greaterOrEqual,
  greaterThan,
  lessOrEqual,
  lessThan,
  not,
  or,
} from "../features/conditions/api.js";
import { cancelEvent, typeOf } from "../features/event-values/api.js";
import {
  every,
  ifElse,
  loopPlayer,
  loopPlayers,
  stopIf,
  stopTrigger,
  unless,
  when,
} from "../features/control/api.js";
import { setAttribute, setCustomName } from "../features/entities/api.js";
import {
  asBossBar,
  asNum,
  asPlayer,
  callStmt,
  defineFunction,
  param,
} from "../features/functions/api.js";
import { giveItem, uuidOf, withAmount } from "../features/items/api.js";
import { memoryList } from "../features/lists/api.js";
import { dividedBy, minus, remainder, round, times } from "../features/math/api.js";
import { distanceBetween } from "../features/mob-control/api.js";
import { healthOf, setHealth } from "../features/player-state/api.js";
import { fmt, item, str } from "../features/values/api.js";
import { add, deleteVar, isSet, localVar, memoryVar, set } from "../features/variables/api.js";
import { location, teleport, world } from "../features/world/api.js";

/** What a boss does again and again while a phase lasts. */
export interface BossSkill<P extends string = string, K extends string = string> {
  /** Ticks between two uses; the first one comes that long after the phase began. */
  everyTicks: number;
  run: (boss: BossCtx<P, K>) => readonly Stmt[];
}

/** A part of the fight, which begins when the health has fallen far enough. */
export interface BossPhase<P extends string = string, K extends string = string> {
  /** The share of its health at which the phase begins; 1 for the first phase. */
  below: number;
  /** Runs once, when the phase begins. */
  enter?: (boss: BossCtx<P, K>) => readonly Stmt[];
  /** By name. A name belongs to one phase only. */
  skills?: { readonly [S in K]?: BossSkill<P, K> };
  /** The color of the boss bar from this phase on. */
  barColor?: BossBarColorName;
}

/** Where the fight takes place: a sphere. */
export interface BossArena {
  center: readonly [x: number, y: number, z: number];
  radius: number;
  /** Default: the main world. */
  world?: string;
}

export interface BossOptions<P extends string, K extends string> {
  /** The type of a living entity, as in spawnEntity(). */
  type: string;
  /** The name over its head and on the boss bar. */
  name: string;
  /** In health points, two to a heart, as in attributes and in `/damage`. */
  health: number;
  arena: BossArena;
  /** By name, from full health downwards. */
  phases: { readonly [N in P]: BossPhase<NoInfer<P>, K> };
  /**
   * Runs once for every player who took part, when the boss is killed,
   * with the share of its health they took: 0.25 is a quarter. What a
   * player has no room for falls at their feet.
   */
  defeated: (player: PlayerExpr, share: NumExpr) => readonly Stmt[];
  /** The smallest share that counts as having taken part (default 0.02); with 0, any damage does. */
  minShare?: number;
}

/** The fight as its phases and skills see it. */
export interface BossCtx<P extends string = string, K extends string = string> {
  /** There is a fight. */
  alive(): Cond;
  /** The boss, looked up anew each time; no value when there is no fight. */
  entity(): EntityExpr;
  /** The health left, from 1 down to 0; 0 when there is no fight, too. */
  healthRatio(): NumExpr;
  /** There is a fight, and this is its phase. */
  inPhase(phase: P): Cond;
  /** Go on to a later phase whatever the health; nothing happens when it has begun before. */
  goTo(phase: P): Stmt;
  /** Use a skill now, whatever the phase; nothing happens when there is no fight. */
  use(skill: K): Stmt;
  /** For every player in the arena. */
  forArena(body: (player: PlayerExpr) => readonly Stmt[]): Stmt;
}

/** A boss: the definitions to put in one script, and statements and conditions for any script. */
export interface Boss<P extends string = string, K extends string = string> extends BossCtx<P, K> {
  readonly id: string;
  /** Put these in exactly one `script(...)`. */
  readonly definitions: readonly TopLevel[];
  /** Start the fight in the center of the arena; nothing happens during a fight. */
  summon(): Stmt;
  /** End the fight without a winner. */
  dismiss(): Stmt;
  /** This entity is the boss, also in the event of its death. */
  is(entity: EntityExprInput): Cond;
}

const NAME = /^[a-z][a-z0-9_]*$/;
/** No entity can have more health than this (maxHealth in the server's spigot.yml). */
const MOST_HEALTH = 1024;
/** How long after a hit only the harder part of another one counts, as for every living entity. */
const HURT_TICKS = 10;
/** Ticks between two looks at who is in the arena. */
const LOOK_TICKS = 10;

function requireOptions(id: string, options: BossOptions<string, string>): void {
  const fail = (message: string): never => {
    throw new RangeError(`boss "${id}": ${message}`);
  };
  const { health, arena, minShare = 0, name, phases } = options;
  if (!NAME.test(id)) throw new RangeError(`invalid boss id "${id}"`);
  if (name.trim() === "") fail("name must not be empty");
  if (!(Number.isFinite(health) && health > 0)) fail(`health must be above 0, not ${health}`);
  if (!(Number.isFinite(arena.radius) && arena.radius > 0)) {
    fail(`arena.radius must be above 0, not ${arena.radius}`);
  }
  if (!(arena.center.length === 3 && arena.center.every((n) => Number.isFinite(n)))) {
    fail("arena.center must be [x, y, z]");
  }
  if (!(minShare >= 0 && minShare <= 1)) fail(`minShare must be from 0 to 1, not ${minShare}`);

  const skills = new Set<string>();
  let above: number | null = null;
  for (const [phase, { below, skills: own = {} }] of Object.entries(phases)) {
    if (!NAME.test(phase)) fail(`invalid phase name "${phase}"`);
    if (above === null ? below !== 1 : !(below > 0 && below < above)) {
      fail(
        above === null
          ? `the first phase, "${phase}", must have below: 1`
          : `phase "${phase}": below must be above 0 and less than ${above}, not ${below}`,
      );
    }
    above = below;
    for (const [skill, def] of Object.entries(own)) {
      if (!NAME.test(skill)) fail(`invalid skill name "${skill}"`);
      if (skills.has(skill)) fail(`the skill "${skill}" is in two phases; give each its own name`);
      skills.add(skill);
      const ticks = (def as BossSkill).everyTicks;
      if (!Number.isSafeInteger(ticks) || ticks < 1) {
        fail(`skill "${skill}": everyTicks must be a whole number of at least 1, not ${ticks}`);
      }
    }
  }
  if (above === null) fail("phases must not be empty");
}

/**
 * give() destroys what does not fit, and a fight pays only once: the
 * player cannot come back for the rest, as in a quest. In the engine
 * giveItem() drops it, so every give() becomes one, wherever it is.
 */
function dropWhatDoesNotFit<T>(value: T): T {
  if (typeof value !== "object" || value === null) return value;
  const stmt = value as unknown as Stmt;
  if (stmt.kind === "give") {
    const { target, itemName, amount, loc } = stmt;
    const at = loc === undefined ? {} : { loc };
    const given = withAmount(Object.assign(item(itemName), at), amount);
    return Object.assign(giveItem(target, given), at) as T;
  }
  const inner = Object.entries(value).map(([key, old]) => [key, old, dropWhatDoesNotFit(old)]);
  const changed = inner.filter(([, old, now]) => old !== now);
  if (changed.length === 0) return value; // Most of it is no statement: leave it as it is.
  const copy = (Array.isArray(value) ? [...value] : { ...value }) as Record<string, unknown>;
  for (const [key, , now] of changed) copy[key as string] = now;
  return copy as T;
}

/**
 * Define a boss: an actor with phases, skills, a boss bar, and a reward
 * for everybody who fought. Engine-only, as actors are.
 *
 * Nothing about a fight is saved. The health is that of the entity, and
 * the fight is over when the entity is gone, for whatever reason: a look
 * each tick then takes the boss bar away.
 */
export function defineBoss<const P extends string, const K extends string = never>(
  id: string,
  options: BossOptions<P, K>,
): Boss<P, K> {
  requireOptions(id, options as unknown as BossOptions<string, string>);
  const { type, name, health, arena, defeated, minShare = 0.02 } = options;
  const phases = Object.entries(options.phases).map(([phase, def], i) => ({
    phase,
    number: i + 1,
    ...(def as BossPhase<P, K>),
  }));
  const skills = phases.flatMap(({ number, skills: own = {} }) =>
    Object.entries(own).map(([skill, def]) => ({ skill, number, ...(def as BossSkill<P, K>) })),
  );

  // The entity has at most MOST_HEALTH, so damage is scaled down to it.
  const body = Math.min(health, MOST_HEALTH);
  const scale = body / health;
  const hearts = body / 2;

  const self = actor(id);
  const [x, y, z] = arena.center;
  const center = location(x, y, z, arena.world === undefined ? undefined : world(arena.world));
  const fn = (verb: string): string => `boss_${id}_${verb}`;
  const state = (key: string): VariableExpr => memoryVar(`boss_${id}_${key}`);
  /** The number of the phase; not set when there is no fight. */
  const phase = state("phase");
  /** Ticks since the phase began. */
  const age = state("age");
  /** Ticks since the fight began. */
  const clock = state("clock");
  /** The health at the last look, and the player who has hit the boss since, by UUID. */
  const seen = state("seen");
  const hitter = state("hitter");
  /** The last hit, scaled down, and when the time after it began. */
  const lastHit = state("lasthit");
  const hurtAt = state("hurtat");
  const bar = asBossBar(state("bar"));
  const TAKEN = `boss_${id}_taken`;
  /** Hearts taken from the boss, by UUID. */
  const taken = (uuid: Expr): VariableExpr => memoryVar(TAKEN, uuid);

  const phaseNumber = (wanted: string): number =>
    phases.find((p) => p.phase === wanted)?.number ??
    ((): never => {
      throw new RangeError(`boss "${id}": "${wanted}" is not a phase`);
    })();
  const inArena = (p: Expr): Cond =>
    lessOrEqual(distanceBetween(asPlayer(p), center), arena.radius);

  const ctx: BossCtx<P, K> = {
    alive: () => isSet(self),
    entity: () => self,
    healthRatio: () => dividedBy(healthOf(self), hearts),
    inPhase: (wanted) => and(isSet(self), equals(phase, phaseNumber(wanted))),
    goTo: (wanted) => callStmt(fn("reach"), phaseNumber(wanted)),
    use: (skill) => {
      if (!skills.some((s) => s.skill === skill)) {
        throw new RangeError(`boss "${id}": "${skill}" is not a skill`);
      }
      return callStmt(fn(`skill_${skill}`));
    },
    forArena: (run) => loopPlayers([when(inArena(loopPlayer()), ...run(loopPlayer()))]),
  };
  const callback = (what: string, stmts: readonly Stmt[]): readonly Stmt[] =>
    requireOwnPlayer(`boss "${id}": ${what}`, stmts);

  /** Credit what the boss has lost since the last look, which armor and other scripts had a say in. */
  const settle = (now: Expr | number): Stmt[] => [
    set(localVar("now"), now),
    when(
      and(isSet(hitter), greaterThan(seen, localVar("now"))),
      add(taken(hitter), minus(seen, localVar("now"))),
    ),
    set(seen, localVar("now")),
  ];
  const share = asNum(localVar("share"));

  const definitions: TopLevel[] = [
    defineActor(id, { type }, (entity) => [
      callStmt(fn("end")),
      setCustomName(entity, str(name)),
      setAttribute(entity, "max health", body),
      setHealth(entity, hearts),
      set(phase, 0),
      set(clock, 0),
      set(seen, healthOf(entity)),
      set(state("bar"), bossBar({ title: str(name), color: "red" })),
      callStmt(fn("look")),
      callStmt(fn("reach"), 1),
    ]),

    every(1, "ticks", [
      stopIf(not(isSet(phase))),
      // Out of the world for good: an entity in a chunk that is just being
      // unloaded comes back when somebody returns in time.
      when(not(isSet(self)), removeActor(id), callStmt(fn("end")), stopTrigger()),
      ...settle(healthOf(self)),
      deleteVar(hitter),
      add(clock, 1),
      add(age, 1),
      ...skills.map(({ skill, number, everyTicks }) =>
        when(
          // At 0 a skill before this one has just gone on to this phase.
          and(equals(phase, number), greaterThan(age, 0), equals(remainder(age, everyTicks), 0)),
          callStmt(fn(`skill_${skill}`)),
        ),
      ),
      // After the skills: the time of a phase begins at 0.
      ...phases
        .slice(1)
        .map(({ number, below }) =>
          when(lessOrEqual(ctx.healthRatio(), below), callStmt(fn("reach"), number)),
        ),
      setBossBarProgress(bar, ctx.healthRatio()),
      when(equals(remainder(clock, LOOK_TICKS), 0), callStmt(fn("look"))),
    ]),

    // After the scripts that change the damage.
    ...(scale === 1
      ? []
      : [
          onDamage([when(isActor(victim(), id), ...scaleDown())], {
            victim: type,
            priority: "highest",
          }),
        ]),
    // Only what nobody has cancelled gets here.
    onDamage(
      [
        when(
          isActor(victim(), id),
          ...(scale === 1 ? [] : keepHurtTime()),
          callStmt(fn("hit"), attacker()),
        ),
      ],
      { victim: type, priority: "monitor" },
    ),
    defineFunction(fn("hit"), [param("by", "entity")], null, [
      ...settle(healthOf(self)),
      deleteVar(hitter),
      when(equals(fmt(typeOf(localVar("by"))), str("player")), set(hitter, uuidOf(localVar("by")))),
    ]),

    onDeath([when(isActor(victim(), id), callStmt(fn("won")))], { victim: type }),
    defineFunction(fn("won"), [], null, [
      ...settle(0),
      loopPlayers([
        // Without it the share would be 0, not unset.
        when(
          isSet(taken(uuidOf(loopPlayer()))),
          set(
            localVar("shares", uuidOf(loopPlayer())),
            // Rounded: the health of an entity is a float.
            round(dividedBy(taken(uuidOf(loopPlayer())), hearts), 4),
          ),
        ),
      ]),
      // First, so that nothing in the rewards can keep the fight alive.
      callStmt(fn("end")),
      loopPlayers([
        when(
          greaterOrEqual(localVar("shares", uuidOf(loopPlayer())), minShare),
          callStmt(fn("defeated"), loopPlayer(), localVar("shares", uuidOf(loopPlayer()))),
        ),
      ]),
    ]),
    defineFunction(
      fn("defeated"),
      [param("p", "player"), param("share", "number")],
      null,
      dropWhatDoesNotFit(callback("defeated", defeated(asPlayer(localVar("p")), share))),
    ),

    // Everybody in the arena sees the bar, and the boss stays there.
    defineFunction(fn("look"), [], null, [
      loopPlayers([
        ifElse(
          inArena(loopPlayer()),
          [addBossBarViewer(bar, loopPlayer())],
          [removeBossBarViewer(bar, loopPlayer())],
        ),
      ]),
      // Not within reach is also: in another world.
      unless(lessOrEqual(distanceBetween(self, center), arena.radius), teleport(self, center)),
    ]),
    defineFunction(fn("end"), [], null, [
      loopPlayers([removeBossBarViewer(bar, loopPlayer())]),
      ...[phase, age, clock, seen, hitter, lastHit, hurtAt, state("bar")].map((v) => deleteVar(v)),
      deleteVar(memoryList(TAKEN)),
    ]),

    // Every phase on the way begins, so that a hard hit skips none.
    defineFunction(
      fn("reach"),
      [param("to", "number")],
      null,
      phases.map(({ number, barColor, enter }) =>
        when(
          and(lessThan(phase, number), greaterOrEqual(localVar("to"), number)),
          set(phase, number),
          set(age, 0),
          ...(barColor === undefined ? [] : [setBossBarColor(bar, barColor)]),
          ...(enter === undefined ? [] : [callStmt(fn(`enter_${number}`))]),
        ),
      ),
    ),
    ...phases.flatMap(({ phase: at, number, enter }) =>
      enter === undefined
        ? []
        : [
            defineFunction(
              fn(`enter_${number}`),
              [],
              null,
              callback(`the start of phase "${at}"`, enter(ctx)),
            ),
          ],
    ),
    ...skills.map(({ skill, run }) =>
      defineFunction(fn(`skill_${skill}`), [], null, [
        stopIf(not(isSet(self))),
        ...callback(`the skill "${skill}"`, run(ctx)),
      ]),
    ),
  ];

  /**
   * The server compares a hit with the last one to see whether it comes
   * too soon, but does so before this scales it down: every later hit
   * would look like a harder one.
   */
  function scaleDown(): Stmt[] {
    const scaled = localVar("scaled");
    return [
      set(scaled, times(damageAmount(), scale)),
      when(
        and(lessThan(minus(clock, hurtAt), HURT_TICKS), lessOrEqual(scaled, lastHit)),
        cancelEvent(),
        stopTrigger(),
      ),
      setDamage(scaled),
    ];
  }
  /** A harder hit in that time does not start it anew. */
  function keepHurtTime(): Stmt[] {
    return [
      set(lastHit, damageAmount()),
      when(
        or(not(isSet(hurtAt)), greaterOrEqual(minus(clock, hurtAt), HURT_TICKS)),
        set(hurtAt, clock),
      ),
    ];
  }

  return {
    ...ctx,
    id,
    definitions,
    summon: () => unless(isSet(self), summonActor(id, center)),
    dismiss: () => removeActor(id),
    is: (entity) => isActor(entity, id),
  };
}
