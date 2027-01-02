/**
 * Static evaluation of script programs into a voxel map.
 *
 * This follows the statements that place blocks at positions and
 * with materials the build already knows. It is not a second
 * engine: whatever depends on the running server becomes an
 * {@link Unknown}, and a statement that needs one is listed as not
 * shown, with its source position, instead of being guessed.
 */
import type {
  Cond,
  Expr,
  ExtArgs,
  Script,
  SourceLoc,
  Stmt,
  TopLevel,
  VariableExpr,
} from "../ast.js";
import type { CommandArgSpec } from "../features/commands/ast.js";
import type { FunctionParam } from "../features/functions/ast.js";
import { blockColor } from "./colors.js";
import { keepJoints, updateConnections } from "./connect.js";
import {
  BUILD_HEIGHT,
  FILL_LIMIT,
  commandName,
  isIrrelevant,
  isVanilla,
  mayMove,
  issuedCommand,
  parseCommand,
  runBlockCommand,
} from "./console.js";
import { mixFill, noiseFill, uniformFill } from "./fill.js";
import { corners, paintShape, walkSize, type Point, type Shape } from "./region.js";
import { Store, indexSegment, tableLiteralSegment, tableRuntimeSegment } from "./store.js";
import {
  Unknown,
  arithmetic,
  elementType,
  equalValues,
  firstUnknown,
  hasType,
  isList,
  isLocation,
  isObject,
  math,
  numberRelation,
  scalar,
  spread,
  stringify,
  type EntityValue,
  type LocationValue,
  type Value,
} from "./values.js";
import { MAX_Y, MIN_Y, Palette, VoxelMap, inWorld, type Bounds } from "./voxels.js";

/** The world three-argument locations and console commands use. */
export const MAIN_WORLD = "world";

export interface PreviewSource {
  /** Shown in messages, e.g. "examples/paint.ts". */
  name: string;
  script: Script;
}

export interface EvaluateOptions {
  /** Where the player or event stands; without it, relative positions are unknown. */
  at?: Point;
  /** Which entries to run, in order: `/command args` or an entry label. Default: all. */
  run?: readonly string[];
}

/** One line of the report: something not shown, or shown under an assumption. */
export interface Remark {
  /** The builder or construct, e.g. "setBlockAt". */
  what: string;
  why: string;
  loc?: SourceLoc;
  /** How often it came up (a statement in a loop repeats). */
  count: number;
}

export interface Evaluation {
  /** Everything placed, by world name. */
  worlds: Map<string, VoxelMap>;
  /** Labels of the entries that ran, in order. */
  ran: string[];
  /** Statements whose effect the preview does not show. */
  skipped: Remark[];
  /** What is shown, but only under an assumption. */
  notes: Remark[];
}

/** Work limits: a preview must end even when the script would not. */
const MAX_STATEMENTS = 5_000_000;
const MAX_WHILE_ROUNDS = 10_000;
const MAX_CALL_DEPTH = 64;
const MAX_SHAPE_WALK = 100_000_000;

const NEEDS_AT = "only known at run time (pass --at x,y,z to assume a position)";

/** Statements that show something in game which this preview does not draw. */
const UNDRAWN: Readonly<Partial<Record<Stmt["kind"], readonly [builder: string, why: string]>>> = {
  spawnParticle: ["spawnParticle", "particles are not drawn"],
  spawnParticles: ["spawnParticles", "particles are not drawn"],
  launchFirework: ["launchFirework", "fireworks are not drawn"],
  spawnEntity: ["spawnEntity", "entities are not drawn"],
  spawnInteraction: ["spawnInteraction", "entities are not drawn"],
  spawnDisplay: ["display entity", "entities are not drawn"],
  dropItem: ["dropItem", "dropped items are not drawn"],
  setBlockData: ["setBlockData", "block states are not drawn"],
  extStmt: ["extension statement", "extensions run only on the server"],
};

/** The statements that place blocks by themselves. */
const PLACING: ReadonlySet<string> = new Set(["paint", "setBlock", "fillBlocks"]);

/** The most blocks one fillBlocks may cover (the engine's FillBlocksFeature). */
const FILL_BLOCKS_LIMIT = 100_000;
const WORLD_EDGE = 30_000_000;

const BUILDER_NAMES: Readonly<Partial<Record<Stmt["kind"], string>>> = {
  setBlock: "setBlockAt",
  while: "whileLoop",
};

type FunctionDecl = Extract<TopLevel, { kind: "function" }>;

type ExtensionNode =
  | Extract<Stmt, { kind: "extStmt" }>
  | Extract<Expr, { kind: "extExpr" }>
  | Extract<Cond, { kind: "extCond" }>;
type ActingNode =
  | Extract<Expr, { kind: "functionCall" | "extExpr" }>
  | Extract<Cond, { kind: "extCond" }>;

/** The variable or list a statement writes, or null for any other node. */
function writeTarget(node: object): { kind: string; name: string } | null {
  const stmt = node as Stmt;
  switch (stmt.kind) {
    case "setVar":
    case "addVar":
    case "removeVar":
      return stmt.variable;
    case "listAdd":
    case "listRemove":
      return stmt.list;
    case "deleteVar":
    case "textReplace":
    case "createBossBarSection":
      return stmt.target;
    default:
      return null;
  }
}

/**
 * Where players and entities stand, kept with the global variables so
 * that branches, loops and calls treat it like one. No script can
 * name a variable like this.
 */
const POSITION = "\0position";

function issuedName(command: string | null): string | null {
  return command === null ? null : commandName(issuedCommand(command));
}

function unknownArgument(index: number): Unknown {
  return new Unknown(`argument ${index} is only known at run time (pass --run "/command value")`);
}

/** What some code does to global variables, by the names of the outermost lists. */
interface Reach {
  mentions: ReadonlySet<string>;
  writes: ReadonlySet<string>;
}

function overlap(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  return [...a].some((name) => b.has(name));
}

function rootName(variable: string): string {
  return (variable.split("::", 1)[0] as string).toLowerCase();
}

/** The variables handed to an extension as they are, which is how it can write them. */
function variableSlots(args: ExtArgs): VariableExpr[] {
  return Object.values(args).filter(
    (arg): arg is VariableExpr =>
      typeof arg === "object" && "kind" in arg && arg.kind === "variable",
  );
}

/** Can these statements end the trigger or function they are in? */
function mayEnd(node: unknown): boolean {
  if (typeof node !== "object" || node === null) return false;
  const { kind } = node as { kind?: string };
  return kind === "stop" || kind === "return" || Object.values(node).some(mayEnd);
}

/** Why a statement list ended early: `stop` / `return`. */
interface Ended {
  value: Value;
}

interface Context {
  locals: Store;
  /** Absent inside functions, which have no event context. */
  event: { player: EntityValue | null; other: EntityValue; cancelled: boolean | Unknown } | null;
  args: readonly Value[] | null;
  loopValue: Value;
  loopIndex: Value;
  loopPlayer: Value;
  depth: number;
}

interface Entry {
  label: string;
  body: readonly Stmt[];
  /** Command names it answers to, lowercase. */
  commands: readonly string[];
  args: readonly CommandArgSpec[];
  /** Commands only players may use, and periodicals, which have no player at all. */
  playersOnly?: boolean;
  periodical?: boolean;
}

const isLoad = (entry: Entry): boolean => entry.label === "on load";

export function evaluate(
  sources: readonly PreviewSource[],
  options: EvaluateOptions = {},
): Evaluation {
  return new Evaluator(sources, options).run();
}

/** The previewable entry points of some scripts, by label. */
export function entryLabels(sources: readonly PreviewSource[]): string[] {
  return entriesOf(sources).map((entry) => entry.label);
}

function entriesOf(sources: readonly PreviewSource[]): Entry[] {
  const entries: Entry[] = [];
  for (const { script } of sources) {
    for (const top of script.body) {
      if (top.kind === "command") {
        entries.push({
          label: `/${top.name}`,
          body: top.body,
          commands: [top.name, ...(top.aliases ?? [])].map((name) => name.toLowerCase()),
          args: top.args,
          playersOnly: top.executableBy === "players",
        });
      } else if (top.kind === "event" || top.kind === "extEvent" || top.kind === "periodical") {
        const label =
          top.kind === "event"
            ? `on ${top.event}`
            : top.kind === "extEvent"
              ? `on ${top.id}`
              : `every ${top.amount} ${top.unit}`;
        entries.push({
          label,
          body: top.body,
          commands: [],
          args: [],
          periodical: top.kind === "periodical" || (top.kind === "event" && top.event === "load"),
        });
      }
    }
  }
  // Loading comes before anything else, whatever the order in the file.
  return [...entries.filter(isLoad), ...entries.filter((entry) => !isLoad(entry))];
}

class Remarks {
  private readonly byKey = new Map<string, Remark>();

  add(what: string, why: string, loc: SourceLoc | undefined, count = 1): void {
    const key = `${loc?.file}:${loc?.line}:${loc?.column}:${what}:${why}`;
    const known = this.byKey.get(key);
    if (known !== undefined) known.count += count;
    else this.byKey.set(key, { what, why, count, ...(loc === undefined ? {} : { loc }) });
  }

  list(): Remark[] {
    return [...this.byKey.values()];
  }
}

class OutOfBudget extends Error {}

class Evaluator {
  private readonly palette = new Palette();
  private readonly worlds = new Map<string, VoxelMap>();
  private readonly globals = new Store(true);
  private readonly functions = new Map<string, FunctionDecl[]>();
  /** Build-time tables by name, keyed by the variable-index segment form. */
  private readonly tables = new Map<string, Map<string, Value>>();
  private readonly entries: Entry[];
  private readonly skipped = new Remarks();
  private readonly notes = new Remarks();
  private readonly showing = new WeakMap<object, boolean>();
  private readonly reached = new WeakMap<object, Reach>();
  private relevant: ReadonlySet<string> | null = null;
  private readonly nested = new WeakMap<object, readonly ActingNode[]>();
  private readonly here: LocationValue | Unknown;
  /**
   * Console commands issued while a command's own body still runs:
   * the server holds them back until that body ends or waits. Null
   * where they run at once (events, periodicals, after a wait).
   */
  private held: (() => void)[] | null = null;
  /** Is an onLoad handler running that has not waited yet? Skript does not know the scripts' own commands then. */
  private loading = false;
  /** Can the running entry change the picture? If not, its assumptions do not matter. */
  private placing = false;
  /** How many commands deep the running one was dispatched by another. */
  private nesting = 0;
  private statements = 0;
  /** The statement being evaluated: calls inside expressions have no position of their own. */
  private where: SourceLoc | undefined;
  private randomState = 0x5eed;

  constructor(
    sources: readonly PreviewSource[],
    private readonly options: EvaluateOptions,
  ) {
    this.entries = entriesOf(sources);
    for (const { script } of sources) {
      for (const top of script.body) {
        if (top.kind === "function") {
          const overloads = this.functions.get(top.name) ?? [];
          overloads.push(top);
          this.functions.set(top.name, overloads);
        } else if (top.kind === "tableDef") {
          const entries = new Map<string, Value>();
          for (const [key, value] of top.entries) {
            const segment = tableLiteralSegment(key);
            if (!(segment instanceof Unknown)) entries.set(segment, value);
          }
          this.tables.set(top.name.toLowerCase(), entries);
        }
      }
    }
    const { at } = options;
    this.here =
      at === undefined
        ? new Unknown(NEEDS_AT)
        : { type: "location", x: at[0], y: at[1], z: at[2], world: MAIN_WORLD };
  }

  run(): Evaluation {
    const chosen = this.chooseEntries();
    try {
      for (const { entry, args } of chosen) {
        this.globals.set(POSITION, this.here);
        this.runEntry(entry, args);
      }
    } catch (error) {
      if (!(error instanceof OutOfBudget)) throw error;
      this.skipped.add("evaluation", error.message, undefined);
    }
    return {
      worlds: this.worlds,
      ran: chosen.map(({ entry }) => entry.label),
      skipped: this.skipped.list(),
      notes: this.notes.list(),
    };
  }

  private chooseEntries(): { entry: Entry; args: readonly Value[] | null }[] {
    const { run } = this.options;
    if (run === undefined || run.length === 0) {
      return this.entries.map((entry) => ({ entry, args: null }));
    }
    return run.map((request) => {
      const text = request.trim();
      const [word = "", ...rest] = text.replace(/^\//, "").split(/\s+/);
      const command = this.entries.find((e) => e.commands.includes(word.toLowerCase()));
      if (command !== undefined) {
        return { entry: command, args: this.commandArguments(command, rest) };
      }
      const labelled = this.entries.find((e) => e.label.toLowerCase() === text.toLowerCase());
      if (labelled !== undefined) return { entry: labelled, args: null };
      const known = this.entries.map((e) => e.label).join(", ") || "(none)";
      throw new Error(`nothing to run is called "${request}"; this script has: ${known}`);
    });
  }

  /** Command arguments as typed after the name, converted by their declared types. */
  private commandArguments(entry: Entry, words: readonly string[]): readonly Value[] {
    return entry.args.map((spec, i): Value => {
      const last = i === entry.args.length - 1;
      const word = last && spec.type === "text" ? words.slice(i).join(" ") : (words[i] ?? "");
      if (word === "") return spec.optional ? null : unknownArgument(i + 1);
      switch (spec.type) {
        case "integer":
        case "number": {
          const n = Number(word);
          if (Number.isNaN(n)) throw new Error(`${entry.label}: "${word}" is not a number`);
          return n;
        }
        case "boolean":
          return word === "true";
        case "player":
        case "offlinePlayer":
          return { type: "entity", player: true };
        case "item":
          return { type: "item", name: word.replace(/^minecraft:/, "") };
        case "text":
          return word;
      }
    });
  }

  private runEntry(
    entry: Entry,
    args: readonly Value[] | null,
    player: EntityValue | null = { type: "entity", player: true },
  ): void {
    const { placing } = this;
    this.placing = this.matters(entry.body);
    if (entry.commands.length > 0) this.held = [];
    this.loading = isLoad(entry);
    try {
      if (this.placing) this.runBody(entry, args, player);
    } finally {
      this.releaseHeld();
      this.loading = false;
      this.placing = placing;
    }
  }

  /** A command of the previewed scripts, issued as the console. */
  private runOwnCommand(
    entry: Entry,
    text: string,
    stmt: Extract<Stmt, { kind: "executeConsoleCommand" }>,
  ): void {
    if (this.nesting >= MAX_CALL_DEPTH) {
      this.forget(entry.body, null, `${entry.label}, which runs itself`);
      return this.skip(stmt, `${entry.label} runs itself more than ${MAX_CALL_DEPTH} levels deep`);
    }
    if (entry.playersOnly === true) {
      return this.skip(stmt, `${entry.label} is for players only, so the console cannot run it`);
    }
    const words = text.trim().split(/\s+/).slice(1);
    let args: readonly Value[];
    try {
      args = this.commandArguments(entry, words);
    } catch (error) {
      return this.skip(stmt, (error as Error).message);
    }
    if (args.some((arg) => arg instanceof Unknown)) {
      return this.skip(stmt, `${entry.label} is missing an argument, so it does not run`);
    }
    this.nesting++;
    // The console is not a player.
    this.runEntry(entry, args, null);
    this.nesting--;
  }

  private releaseHeld(): void {
    const { held } = this;
    this.held = null;
    for (const run of held ?? []) run();
  }

  private runBody(entry: Entry, args: readonly Value[] | null, player: EntityValue | null): void {
    this.execute(entry.body, {
      locals: new Store(false),
      event:
        entry.periodical === true
          ? null
          : {
              player,
              other: { type: "entity", player: false },
              cancelled: false,
            },
      args,
      loopValue: null,
      loopIndex: null,
      loopPlayer: null,
      depth: 0,
    });
  }

  // -----------------------------------------------------------------
  // Statements
  // -----------------------------------------------------------------

  private execute(body: readonly Stmt[], ctx: Context): Ended | undefined {
    const outer = this.where;
    for (const stmt of body) {
      this.where = stmt.loc;
      if (++this.statements > MAX_STATEMENTS) {
        throw new OutOfBudget(
          `stopped after ${MAX_STATEMENTS} statements; everything later is missing`,
        );
      }
      const ended = this.statement(stmt, ctx);
      if (ended !== undefined) {
        this.where = outer;
        return ended;
      }
    }
    this.where = outer;
    return undefined;
  }

  private skip(stmt: Stmt, why: string): undefined {
    const what = UNDRAWN[stmt.kind]?.[0] ?? BUILDER_NAMES[stmt.kind] ?? (stmt.kind as string);
    this.skipped.add(what, why, stmt.loc);
    return undefined;
  }

  private statement(stmt: Stmt, ctx: Context): Ended | undefined {
    switch (stmt.kind) {
      case "paint":
        return this.paint(stmt, ctx);
      case "setBlock":
        return this.setBlock(stmt, ctx);
      case "fillBlocks":
        return this.fillBlocks(stmt, ctx);
      case "executeConsoleCommand":
        return this.consoleCommand(stmt, ctx);

      case "setVar":
        this.assign(stmt.variable, this.expr(stmt.value, ctx), ctx);
        return undefined;
      case "addVar":
      case "removeVar": {
        const store = this.storeOf(stmt.variable, ctx);
        const key = this.key(stmt.variable, ctx);
        const value = this.expr(stmt.value, ctx);
        if (key instanceof Unknown) {
          store.lose(stmt.variable.name.toLowerCase(), key);
          return undefined;
        }
        const current = store.get(key);
        const unknown = firstUnknown(value, current);
        if (unknown !== null) store.set(key, unknown);
        else if (typeof value === "number") {
          const from = typeof current === "number" ? current : 0;
          store.set(key, stmt.kind === "addVar" ? from + value : from - value);
        }
        return undefined;
      }
      case "deleteVar": {
        const store = this.storeOf(stmt.target, ctx);
        if (stmt.target.kind === "variableList" || stmt.target.kind === "localVariableList") {
          store.clearList(stmt.target.name);
        } else {
          this.assign(stmt.target, null, ctx);
        }
        return undefined;
      }
      case "listAdd":
        this.storeOf(stmt.list, ctx).append(stmt.list.name, this.expr(stmt.value, ctx));
        return undefined;
      case "listRemove": {
        const store = this.storeOf(stmt.list, ctx);
        const entries = store.entries(stmt.list.name);
        const values = this.expr(stmt.value, ctx);
        if (entries instanceof Unknown || values instanceof Unknown) {
          store.lose(
            stmt.list.name.toLowerCase(),
            entries instanceof Unknown ? entries : (values as Unknown),
          );
          return undefined;
        }
        for (const value of spread(values)) {
          const found = entries.findIndex(([, element]) => this.equal(element, value) === true);
          if (found < 0) continue;
          const [[index]] = entries.splice(found, 1) as [(typeof entries)[number]];
          store.set(`${stmt.list.name.toLowerCase()}::${indexSegment(index) as string}`, null);
        }
        return undefined;
      }

      case "if":
        return this.branch(stmt, ctx);
      case "loopTimes": {
        const count = this.expr(stmt.count, ctx);
        if (count instanceof Unknown) return this.skipLoop(stmt, stmt.body, count, ctx);
        const times = typeof count === "number" ? count : 0;
        for (let i = 1; i <= times; i++) {
          const ended = this.execute(stmt.body, { ...ctx, loopValue: i });
          if (ended !== undefined) return ended;
        }
        return undefined;
      }
      case "loopRange": {
        const from = this.expr(stmt.from, ctx);
        const to = this.expr(stmt.to, ctx);
        const unknown = firstUnknown(from, to);
        if (unknown !== null) return this.skipLoop(stmt, stmt.body, unknown, ctx);
        const start = typeof from === "number" ? from : 0;
        const end = typeof to === "number" ? to : 0;
        const step = start <= end ? 1 : -1;
        for (let v = start; step > 0 ? v <= end : v >= end; v += step) {
          const ended = this.execute(stmt.body, { ...ctx, loopValue: v });
          if (ended !== undefined) return ended;
        }
        return undefined;
      }
      case "loopList": {
        const { list } = stmt;
        let entries: readonly (readonly [Value, Value])[] | Unknown;
        if (list.kind === "variableList" || list.kind === "localVariableList") {
          entries = this.storeOf(list, ctx).entries(list.name);
        } else {
          const value = this.expr(list, ctx);
          entries =
            value instanceof Unknown
              ? value
              : isList(value)
                ? value.map((element, i) => [i + 1, element] as const)
                : [];
        }
        if (entries instanceof Unknown) return this.skipLoop(stmt, stmt.body, entries, ctx);
        for (const [loopIndex, loopValue] of entries) {
          const ended = this.execute(stmt.body, { ...ctx, loopIndex, loopValue });
          if (ended !== undefined) return ended;
        }
        return undefined;
      }
      case "loopPlayers": {
        if (this.shows(stmt.body)) {
          this.notes.add("loopPlayers", "shown for one player", stmt.loc);
        }
        const player: Value = { type: "entity", player: true };
        return this.execute(stmt.body, { ...ctx, loopPlayer: player, loopValue: player });
      }
      case "while":
        return this.whileLoop(stmt, ctx);

      case "callStmt":
        if (this.callMatters(stmt.name)) this.call(stmt.name, stmt.args, ctx, stmt);
        else this.runNested(stmt, ctx);
        return undefined;
      case "return":
        return { value: this.expr(stmt.value, ctx) };
      case "wait":
      case "waitFor":
      case "loadChunk":
        this.runNested(stmt, ctx);
        this.loading = false;
        if (ctx.depth === 0) this.releaseHeld();
        else if (this.placing) {
          this.notes.add(
            stmt.kind === "loadChunk" ? "loadChunk" : "wait",
            "on a server the caller goes on while the function waits; here the rest of it runs first",
            stmt.loc,
          );
        }
        return undefined;
      case "cancelEvent":
      case "uncancelEvent":
        if (ctx.event !== null) ctx.event.cancelled = stmt.kind === "cancelEvent";
        return undefined;
      case "stop":
        return { value: null };

      case "teleport":
      case "setVelocity":
        this.runNested(stmt, ctx);
        this.loseTrack(`"${stmt.kind}"`);
        return undefined;

      case "createBossBarSection":
        this.runNested(stmt, ctx);
        this.assign(stmt.target, new Unknown("a boss bar only exists at run time"), ctx);
        return this.execute(stmt.body, { ...ctx, event: null });
      case "textReplace":
        this.runNested(stmt, ctx);
        this.assign(stmt.target, new Unknown("text replacement is not evaluated"), ctx);
        return undefined;

      default: {
        this.runNested(stmt, ctx);
        if (stmt.kind === "extStmt") this.loseTrack(`the extension "${stmt.id}"`);
        const undrawn = UNDRAWN[stmt.kind];
        return undrawn === undefined ? undefined : this.skip(stmt, undrawn[1]);
      }
    }
  }

  private paint(stmt: Extract<Stmt, { kind: "paint" }>, ctx: Context): undefined {
    const shape = this.expr(stmt.shape, ctx);
    const fill = this.expr(stmt.fill, ctx);
    const replace = stmt.replace === undefined ? undefined : this.expr(stmt.replace, ctx);
    const unknown = firstUnknown(shape, fill, replace ?? null);
    if (unknown !== null) return this.skip(stmt, unknown.reason);
    if (!isObject(shape) || shape.type !== "shape") {
      return this.skip(stmt, "the shape has no value, so the engine paints nothing");
    }
    if (!isObject(fill) || fill.type !== "fill") {
      return this.skip(stmt, "the fill has no value, so the engine paints nothing");
    }
    let replaceOnly: number | null = null;
    if (replace !== undefined) {
      const material = this.material(replace);
      if (material instanceof Unknown) return this.skip(stmt, material.reason);
      if (material === null) {
        return this.skip(stmt, "`replace` names no material, so the engine paints nothing");
      }
      replaceOnly = this.palette.materials[this.stateId(material)] as number;
    }
    const cost = walkSize(shape.shape);
    if (cost > MAX_SHAPE_WALK) {
      return this.skip(stmt, `the shape spans ${cost} positions, too many to preview`);
    }
    const outcome = paintShape(this.world(shape.world), shape.shape, fill.fill, replaceOnly);
    if (outcome.outside > 0) this.noteOutside(stmt, outcome.outside);
    if (outcome.assumedAir > 0) this.noteAssumedAir(stmt);
    return undefined;
  }

  private setBlock(stmt: Extract<Stmt, { kind: "setBlock" }>, ctx: Context): undefined {
    const at = this.expr(stmt.location, ctx);
    const material = this.material(this.expr(stmt.item, ctx));
    const unknown = at instanceof Unknown ? at : material instanceof Unknown ? material : null;
    if (unknown !== null) return this.skip(stmt, unknown.reason);
    if (!isLocation(at)) return this.skip(stmt, "the location has no value, so nothing is placed");
    if (material === null || material instanceof Unknown) {
      return this.skip(stmt, "the item names no material, so nothing is placed");
    }
    const [x, y, z] = blockOf(at);
    if (!inWorld(x, y, z)) {
      this.noteOutside(stmt, 1);
      return undefined;
    }
    const map = this.world(at.world);
    map.set(x, y, z, this.stateId(material));
    updateConnections(map, x, y, z, false);
    return undefined;
  }

  private fillBlocks(stmt: Extract<Stmt, { kind: "fillBlocks" }>, ctx: Context): undefined {
    const from = this.expr(stmt.from, ctx);
    const to = this.expr(stmt.to, ctx);
    const material = this.material(this.expr(stmt.item, ctx));
    const unknown = firstUnknown(from, to) ?? (material instanceof Unknown ? material : null);
    if (unknown !== null) return this.skip(stmt, unknown.reason);
    if (!isLocation(from) || !isLocation(to)) {
      return this.skip(stmt, "a corner has no value, so nothing is placed");
    }
    if (from.world !== to.world) {
      return this.skip(stmt, "the corners are in different worlds, so nothing is placed");
    }
    if (material === null || material instanceof Unknown) {
      return this.skip(stmt, "the item names no material, so nothing is placed");
    }
    const [lo, hi] = corners(blockOf(from), blockOf(to));
    if ([lo[0], lo[2], hi[0], hi[2]].some((n) => Math.abs(n) > WORLD_EDGE)) {
      return this.skip(stmt, "a corner lies beyond the edge of the world, so nothing is placed");
    }
    const area = (hi[0] - lo[0] + 1) * (hi[2] - lo[2] + 1);
    const height = hi[1] - lo[1] + 1;
    lo[1] = Math.max(lo[1], MIN_Y);
    hi[1] = Math.min(hi[1], MAX_Y);
    const inside = area * Math.max(0, hi[1] - lo[1] + 1);
    const limit = stmt.physics ? FILL_LIMIT : FILL_BLOCKS_LIMIT;
    if (inside > limit) {
      return this.skip(stmt, `it covers ${inside} blocks, over the limit of ${limit}`);
    }
    if (inside < area * height) this.noteOutside(stmt, area * height - inside);
    const map = this.world(from.world);
    const id = this.stateId(material);
    for (let y = lo[1]; y <= hi[1]; y++) {
      for (let x = lo[0]; x <= hi[0]; x++) {
        for (let z = lo[2]; z <= hi[2]; z++) {
          const current = map.get(x, y, z);
          const wanted = stmt.physics ? keepJoints(map, current, id) : id;
          if (current === wanted) continue;
          map.set(x, y, z, wanted);
          if (stmt.physics) updateConnections(map, x, y, z, false);
        }
      }
    }
    return undefined;
  }

  private consoleCommand(
    stmt: Extract<Stmt, { kind: "executeConsoleCommand" }>,
    ctx: Context,
  ): undefined {
    const text = this.expr(stmt.command, ctx);
    if (text instanceof Unknown) {
      const known = issuedName(this.issued(stmt));
      this.dispatch(() => this.forget(stmt, null, "a command only known at run time"));
      const own = this.entries.find((entry) => known !== null && entry.commands.includes(known));
      if (known !== null && (own === undefined ? isIrrelevant(known) : !this.shows(own.body))) {
        return undefined;
      }
      return this.skip(stmt, text.reason);
    }
    if (typeof text !== "string") return undefined;
    const name = commandName(text);
    const own = this.entries.find((entry) => entry.commands.includes(name));
    if (own !== undefined) {
      if (this.loading && own.playersOnly !== true) {
        this.forget(own.body, null, `${own.label}, run while the scripts load`);
        return this.skip(
          stmt,
          `Skript cannot run ${own.label} while the scripts load, only the engine can: put a wait(1, "ticks") before it`,
        );
      }
      this.dispatch(() => this.runOwnCommand(own, text, stmt));
      return undefined;
    }
    const parsed = parseCommand(text);
    this.dispatch(() => this.forgetCommand(text, "a command not followed here"));
    if (parsed.kind === "irrelevant") return undefined;
    if (parsed.kind === "unsupported") return this.skip(stmt, parsed.reason);
    if (blockColor(parsed.block.name) === null) {
      return this.skip(
        stmt,
        `"${parsed.block.name}" is not a block of Minecraft 1.21.11, so the command fails`,
      );
    }
    this.dispatch(() => {
      const outcome = runBlockCommand(this.world(MAIN_WORLD), parsed);
      if (outcome.rejected !== undefined) this.skip(stmt, outcome.rejected);
      if (outcome.assumedAir > 0) this.noteAssumedAir(stmt);
    });
    return undefined;
  }

  /**
   * The command a statement issues, or null when not even its name is
   * literal. Only the start of it may be: `tp @a ` for `tp @a <x> 0 0`.
   */
  private issued({ command }: Extract<Stmt, { kind: "executeConsoleCommand" }>): string | null {
    if (command.kind === "string") return command.value;
    const head = command.kind === "format" ? command.parts[0] : undefined;
    const literal = typeof head === "object" && head.kind === "string" ? head.value : head;
    if (typeof literal !== "string") return null;
    const inner = issuedCommand(literal);
    if (!/^\S+\s/.test(inner)) return null;
    const name = commandName(inner);
    return name === "execute" || name === "return" ? null : literal;
  }

  private dispatch(run: () => void): void {
    if (this.held === null) run();
    else this.held.push(run);
  }

  private branch(stmt: Extract<Stmt, { kind: "if" }>, ctx: Context): Ended | undefined {
    const cond = this.cond(stmt.cond, ctx);
    const otherwise = stmt.else ?? [];
    if (!(cond instanceof Unknown)) return this.execute(cond ? stmt.then : otherwise, ctx);

    // Undecided: show both branches, then keep only the variables they agree on.
    const locals = ctx.locals.copy();
    const globals = this.globals.copy();
    const cancelled = ctx.event?.cancelled;
    const { loading } = this;
    const first = this.execute(stmt.then, ctx);
    const loadingAfter = this.loading;
    this.loading = loading;
    const cancelledAfter = ctx.event?.cancelled;
    const localsAfter = ctx.locals.copy();
    const globalsAfter = this.globals.copy();
    ctx.locals.restore(locals);
    this.globals.restore(globals);
    if (ctx.event !== null && cancelled !== undefined) ctx.event.cancelled = cancelled;
    const second = this.execute(otherwise, ctx);
    // Only a wait in every branch that goes on is one for what follows.
    if (first === undefined) {
      this.loading = loadingAfter || (second === undefined && this.loading);
    }
    let assumption: string | null = null;
    if (this.shows(stmt.then) || this.shows(otherwise)) {
      assumption =
        stmt.else === undefined ? "shown as if it held" : "both branches are shown, else on top";
    } else if (this.placing && (first === undefined) !== (second === undefined)) {
      assumption = "shown as if the script went on";
    }
    if (assumption !== null) {
      this.notes.add("condition", `${cond.reason}; ${assumption}`, stmt.loc);
    }
    // A branch that stopped the trigger does not reach what follows.
    if (first === undefined) {
      if (second === undefined) {
        ctx.locals.mergeWith(localsAfter);
        this.globals.mergeWith(globalsAfter);
        if (ctx.event !== null && ctx.event.cancelled !== cancelledAfter) {
          ctx.event.cancelled = cond;
        }
      } else {
        ctx.locals.restore(localsAfter);
        this.globals.restore(globalsAfter);
        if (ctx.event !== null && cancelledAfter !== undefined) {
          ctx.event.cancelled = cancelledAfter;
        }
      }
      return undefined;
    }
    return second === undefined ? undefined : { value: new Unknown(cond.reason) };
  }

  private whileLoop(stmt: Extract<Stmt, { kind: "while" }>, ctx: Context): Ended | undefined {
    for (let round = 0; ; round++) {
      const cond = this.cond(stmt.cond, ctx);
      if (cond === false) return undefined;
      if (cond instanceof Unknown) return this.skipLoop(stmt, stmt.body, cond, ctx);
      if (round >= MAX_WHILE_ROUNDS) {
        const why = new Unknown(`cut off after ${MAX_WHILE_ROUNDS} rounds`);
        return this.skipLoop(stmt, stmt.body, why, ctx);
      }
      const ended = this.execute(stmt.body, ctx);
      if (ended !== undefined) return ended;
    }
  }

  /** Leave a loop out, forgetting the variables it would have changed. */
  private skipLoop(stmt: Stmt, body: readonly Stmt[], why: Unknown, ctx: Context): undefined {
    if (this.shows(body)) this.skip(stmt, `the loop is left out: ${why.reason}`);
    else if (this.placing && mayEnd(body)) {
      this.notes.add("loop", `${why.reason}; shown as if the script went on`, stmt.loc);
    }
    const by = "a loop only known at run time";
    this.forget(body, ctx, by);
    // Its commands may be held back, and so act only after what follows.
    if (this.held !== null) this.dispatch(() => this.forget(body, null, by));
    return undefined;
  }

  /**
   * Give up on every variable some code writes, wherever it writes it:
   * directly, through an extension, a function or a command. `ctx` is
   * null for code with local variables of its own.
   */
  private forget(node: unknown, ctx: Context | null, by: string, seen = new Set<unknown>()): void {
    if (typeof node !== "object" || node === null || seen.has(node)) return;
    seen.add(node);
    const { kind } = node as { kind?: string };
    const reason = (name: string): Unknown => new Unknown(`{${name}} is changed by ${by}`);
    const target = writeTarget(node);
    if (target !== null) {
      const store = target.kind.startsWith("local") ? ctx?.locals : this.globals;
      store?.lose(target.name.toLowerCase(), reason(target.name));
    }
    switch (kind) {
      case "teleport":
      case "setVelocity":
        this.loseTrack(by);
        break;
      case "extStmt":
      case "extExpr":
      case "extCond":
        for (const { name } of variableSlots((node as ExtensionNode).args)) {
          this.globals.lose(name.toLowerCase(), reason(name));
        }
        if (kind === "extStmt") this.loseTrack(by);
        break;
      case "callStmt":
      case "functionCall": {
        const overloads = this.functions.get((node as { name: string }).name);
        if (overloads === undefined) this.loseEverything();
        for (const fn of overloads ?? []) this.forget(fn.body, null, by, seen);
        break;
      }
      case "executeConsoleCommand": {
        const stmt = node as Extract<Stmt, { kind: "executeConsoleCommand" }>;
        this.forgetCommand(this.issued(stmt), by, seen);
        break;
      }
      case "cancelEvent":
      case "uncancelEvent":
        if (ctx !== null && ctx.event !== null) {
          ctx.event.cancelled = new Unknown(`the event may be cancelled by ${by}`);
        }
        break;
    }
    for (const child of Object.values(node)) this.forget(child, ctx, by, seen);
  }

  /** Give up on what a console command may change; null when it is not known. */
  private forgetCommand(command: string | null, by: string, seen = new Set<unknown>()): void {
    const name = issuedName(command);
    const own = this.entries.filter(({ commands }) => name !== null && commands.includes(name));
    for (const { body } of own) this.forget(body, null, by, seen);
    // Another script or a plugin may define it.
    if (name === null || (own.length === 0 && !isVanilla(name))) this.loseEverything();
    else if (command !== null && mayMove(command)) this.loseTrack(`the console command "${name}"`);
  }

  /** Code that is not in the previewed files ran, and may have done anything. */
  private loseEverything(): void {
    this.globals.loseAll();
    this.loseTrack("code that is not followed here");
  }

  private loseTrack(by: string): void {
    this.globals.lose(POSITION, new Unknown(`players and entities may have been moved by ${by}`));
  }

  /** Where a player or entity stands: at --at, until something may have moved it. */
  private position(): LocationValue | Unknown {
    return this.globals.get(POSITION) as LocationValue | Unknown;
  }

  /**
   * The parts of a statement or value that act although the preview
   * does not need the whole: function calls, and extensions, which may
   * write the variables they are given.
   */
  private runNested(node: Stmt | Expr | Cond, ctx: Context): void {
    let nested = this.nested.get(node);
    if (nested === undefined) {
      const found: ActingNode[] = [];
      const visit = (value: unknown): void => {
        if (typeof value !== "object" || value === null) return;
        const { kind } = value as { kind?: string };
        if (kind === "functionCall" && !this.callMatters((value as { name: string }).name)) {
          Object.values(value).forEach(visit); // its result is all it has, and that is not needed
        } else if (kind === "functionCall" || kind === "extExpr" || kind === "extCond") {
          found.push(value as ActingNode);
        } else Object.values(value).forEach(visit);
      };
      for (const [key, value] of Object.entries(node)) if (key !== "body") visit(value);
      nested = found;
      this.nested.set(node, nested);
    }
    for (const part of nested) {
      if (part.kind === "extCond") this.cond(part, ctx);
      else this.expr(part, ctx);
    }
    if (node.kind !== "extStmt" && node.kind !== "extExpr" && node.kind !== "extCond") return;
    // A slot that only reads looks the same here, so this errs on the side of not knowing.
    for (const variable of variableSlots(node.args)) {
      const key = this.key(variable, ctx);
      this.globals.lose(
        key instanceof Unknown ? variable.name.toLowerCase() : key,
        new Unknown(`{${variable.name}} was given to the extension "${node.id}", which may set it`),
      );
    }
  }

  /** Can this code change the picture, now or through a global variable? */
  private matters(code: readonly Stmt[]): boolean {
    if (this.shows(code)) return true;
    this.relevant ??= this.relevantGlobals();
    return overlap(this.reach(code).writes, this.relevant);
  }

  /** The global variables that code which shows something depends on, however indirectly. */
  private relevantGlobals(): Set<string> {
    const relevant = new Set<string>();
    const pending = new Set(this.entries.map(({ body }) => body));
    for (let size = -1; size !== relevant.size;) {
      size = relevant.size;
      for (const body of pending) {
        const { mentions, writes } = this.reach(body);
        if (!this.shows(body) && !overlap(writes, relevant)) continue;
        for (const name of mentions) relevant.add(name);
        pending.delete(body);
      }
    }
    return relevant;
  }

  /** The globals some code touches, also through functions and commands. */
  private reach(code: readonly Stmt[]): Reach {
    const known = this.reached.get(code);
    if (known !== undefined) return known;
    const found = { mentions: new Set<string>(), writes: new Set<string>() };
    const seen = new Set<object>();
    const visit = (node: unknown): void => {
      if (typeof node !== "object" || node === null || seen.has(node)) return;
      seen.add(node);
      const { kind, name } = node as { kind?: string; name?: string };
      const target = writeTarget(node);
      if (target !== null && !target.kind.startsWith("local")) {
        found.writes.add(rootName(target.name));
      }
      if (kind === "teleport" || kind === "setVelocity") {
        found.writes.add(POSITION);
      } else if (kind === "locationOf" || kind === "relativeBlock" || kind === "worldOf") {
        found.mentions.add(POSITION);
      } else if (kind === "variable" || kind === "variableList") {
        found.mentions.add(rootName(name as string));
      } else if (kind === "extStmt" || kind === "extExpr" || kind === "extCond") {
        for (const slot of variableSlots((node as ExtensionNode).args)) {
          found.writes.add(rootName(slot.name));
        }
      } else if (kind === "callStmt" || kind === "functionCall") {
        for (const fn of this.functions.get(name as string) ?? []) visit(fn);
      } else if (kind === "executeConsoleCommand") {
        const issued = this.issued(node as Extract<Stmt, { kind: "executeConsoleCommand" }>);
        const name = issuedName(issued);
        const own = this.entries.filter((e) => name !== null && e.commands.includes(name));
        for (const { body } of own) visit(body);
        if (issued !== null && own.length === 0 && mayMove(issued)) found.writes.add(POSITION);
      }
      Object.values(node).forEach(visit);
    };
    visit(code);
    this.reached.set(code, found);
    return found;
  }

  /** Can calling this function change the picture by more than its result? */
  private callMatters(name: string): boolean {
    const overloads = this.functions.get(name);
    return overloads === undefined || overloads.some((fn) => this.matters(fn.body));
  }

  /** Would running these statements change (or fail to change) the picture? */
  private shows(body: readonly Stmt[]): boolean {
    const known = this.showing.get(body);
    if (known !== undefined) return known;
    const seen = new Set<object>();
    const visit = (node: unknown): boolean => {
      if (typeof node !== "object" || node === null || seen.has(node)) return false;
      seen.add(node);
      const { kind, name } = node as { kind?: string; name?: string };
      if (kind !== undefined && (PLACING.has(kind) || kind in UNDRAWN)) return true;
      if (kind === "executeConsoleCommand") {
        const { command } = node as Extract<Stmt, { kind: "executeConsoleCommand" }>;
        if (command.kind !== "string") return true;
        const own = this.entries.find((e) => e.commands.includes(commandName(command.value)));
        if (own !== undefined) return visit(own.body);
        return parseCommand(command.value).kind !== "irrelevant";
      }
      if ((kind === "callStmt" || kind === "functionCall") && name !== undefined) {
        const overloads = this.functions.get(name);
        if (overloads === undefined || overloads.some((fn) => visit(fn.body))) return true;
      }
      return Object.values(node).some(visit);
    };
    const result = visit(body);
    this.showing.set(body, result);
    return result;
  }

  // -----------------------------------------------------------------
  // Remarks
  // -----------------------------------------------------------------

  private noteOutside(stmt: Stmt, count: number): void {
    const why = `blocks outside the build height ${BUILD_HEIGHT} are not placed`;
    this.notes.add(BUILDER_NAMES[stmt.kind] ?? stmt.kind, why, stmt.loc, count);
  }

  private noteAssumedAir(stmt: Stmt): void {
    const why = "it replaces what is already there; ground the script did not place counts as air";
    this.notes.add(BUILDER_NAMES[stmt.kind] ?? stmt.kind, why, stmt.loc);
  }

  // -----------------------------------------------------------------
  // World and materials
  // -----------------------------------------------------------------

  private world(name: string): VoxelMap {
    let map = this.worlds.get(name);
    if (map === undefined) {
      map = new VoxelMap(this.palette);
      this.worlds.set(name, map);
    }
    return map;
  }

  private stateId(material: string): number {
    return this.palette.id({ name: material, props: {} });
  }

  /** The block type an item-ish value names, by the engine's materialOf. */
  private material(value: Value): string | null | Unknown {
    if (value instanceof Unknown) return value;
    if (isObject(value) && value.type === "block") {
      const map = this.worlds.get(value.world);
      const id = map === undefined ? 0 : map.get(value.x, value.y, value.z);
      if (id === 0) return new Unknown("it reads a block the script did not place");
      return (this.palette.states[id] as { name: string }).name;
    }
    const name =
      typeof value === "string"
        ? value
        : isObject(value) && value.type === "item"
          ? value.name
          : null;
    if (name === null) return null;
    const material = name
      .trim()
      .replace(/^minecraft:/i, "")
      .replace(/\s+/g, "_")
      .replace(/\W/g, "")
      .toLowerCase();
    if (blockColor(material) !== null) return material;
    return new Unknown(`"${name}" is not a block of Minecraft 1.21.11`);
  }

  // -----------------------------------------------------------------
  // Variables and functions
  // -----------------------------------------------------------------

  private storeOf(target: { kind: string }, ctx: Context): Store {
    return target.kind.startsWith("local") ? ctx.locals : this.globals;
  }

  private key(
    variable: { name: string; index?: Expr; indices?: readonly Expr[] },
    ctx: Context,
  ): string | Unknown {
    const segments = [variable.name.toLowerCase()];
    const indices =
      variable.indices !== undefined && variable.indices.length > 0
        ? variable.indices
        : variable.index === undefined
          ? []
          : [variable.index];
    for (const index of indices) {
      const segment = indexSegment(this.expr(index, ctx));
      if (segment instanceof Unknown) return segment;
      segments.push(segment);
    }
    return segments.join("::");
  }

  private assign(
    target: Extract<Stmt, { kind: "setVar" }>["variable"],
    value: Value,
    ctx: Context,
  ): void {
    const store = this.storeOf(target, ctx);
    if (target.kind === "variableList" || target.kind === "localVariableList") {
      store.assignList(target.name, value);
      return;
    }
    const key = this.key(target, ctx);
    if (key instanceof Unknown) store.lose(target.name.toLowerCase(), key);
    else store.set(key, scalar(value));
  }

  private call(name: string, argExprs: readonly Expr[], ctx: Context, stmt?: Stmt): Value {
    const args = argExprs.map((arg) => this.expr(arg, ctx));
    const fn = this.pickFunction(name, args);
    if (fn === null) {
      this.loseEverything(); // another file may define it
      const why = `no function "${name}" in the previewed files takes these arguments`;
      if (stmt !== undefined) this.skip(stmt, why);
      else this.skipped.add("function call", why, this.where);
      return new Unknown(why);
    }
    if (ctx.depth >= MAX_CALL_DEPTH) {
      this.loseEverything();
      const why = `"${name}" calls itself more than ${MAX_CALL_DEPTH} levels deep`;
      this.skipped.add("function call", why, fn.loc);
      return new Unknown(why);
    }
    const frame: Context = {
      locals: new Store(false),
      event: null,
      args: null,
      loopValue: null,
      loopIndex: null,
      loopPlayer: null,
      depth: ctx.depth + 1,
    };
    const defaults = fn.params.map((param, i) =>
      i >= args.length && param.default !== undefined ? this.expr(param.default, frame) : null,
    );
    fn.params.forEach((param, i) => {
      const element = elementType(param.type);
      if (element !== null) {
        const values = args.slice(i).flatMap(spread);
        frame.locals.assignList(
          param.name,
          firstUnknown(...values) ?? values.filter((v) => hasType(element, v)),
        );
        return;
      }
      const value = scalar(i < args.length ? (args[i] as Value) : (defaults[i] as Value));
      // A value of the wrong type leaves the parameter unset.
      if (hasType(param.type, value)) frame.locals.set(param.name.toLowerCase(), value);
    });
    // The caller goes on while the function waits, so a wait in it is none for the caller.
    const { loading } = this;
    const ended = this.execute(fn.body, frame);
    this.loading = loading;
    if (ended === undefined || fn.returnType === null) return null;
    const { value } = ended;
    if (value === null || value instanceof Unknown) return value;
    const element = elementType(fn.returnType);
    if (element !== null) return spread(value).filter((v) => hasType(element, v));
    return !isList(value) && hasType(fn.returnType, value) ? value : null;
  }

  /** The overload whose parameters fit best, scored like the engine's selectFunction. */
  private pickFunction(name: string, args: readonly Value[]): FunctionDecl | null {
    const score = (param: FunctionParam, value: Value): number => {
      if (value === null || value instanceof Unknown) return 0;
      if (param.type === "object") return 1;
      return hasType(param.type, scalar(value)) ? 3 : -10;
    };
    let best: FunctionDecl | null = null;
    let bestScore = -Infinity;
    for (const fn of this.functions.get(name) ?? []) {
      const last = fn.params[fn.params.length - 1];
      const plural = last !== undefined && elementType(last.type) !== null;
      if (args.length > fn.params.length && !plural) continue;
      if (fn.params.slice(args.length).some((p) => p.default === undefined)) continue;
      let total = 0;
      fn.params.forEach((param, i) => {
        if (i < args.length && elementType(param.type) === null) {
          total += score(param, args[i] as Value);
        }
      });
      if (total > bestScore) {
        best = fn;
        bestScore = total;
      }
    }
    return best;
  }

  // -----------------------------------------------------------------
  // Conditions
  // -----------------------------------------------------------------

  /** A block compares with a text or an item name by its type. */
  private equal(a: Value, b: Value): boolean | Unknown {
    const named = (value: Value, other: Value): Value => {
      if (!isObject(value) || value.type !== "block" || typeof other !== "string") return value;
      const material = this.material(value);
      return typeof material === "string" ? material.replace(/_/g, " ") : material;
    };
    return equalValues(named(a, b), named(b, a));
  }

  private cond(cond: Cond, ctx: Context): boolean | Unknown {
    switch (cond.kind) {
      case "equals":
        return this.equal(this.expr(cond.left, ctx), this.expr(cond.right, ctx));
      case "notEquals": {
        const equal = this.equal(this.expr(cond.left, ctx), this.expr(cond.right, ctx));
        return equal instanceof Unknown ? equal : !equal;
      }
      case "greaterThan":
      case "greaterOrEqual":
      case "lessThan":
      case "lessOrEqual": {
        const left = this.expr(cond.left, ctx);
        const right = this.expr(cond.right, ctx);
        const unknown = firstUnknown(left, right);
        if (unknown !== null) return unknown;
        if (typeof left !== "number" || typeof right !== "number") return false;
        const relation = numberRelation(left, right);
        if (relation === null) return false;
        if (cond.kind === "greaterThan") return relation > 0;
        if (cond.kind === "greaterOrEqual") return relation >= 0;
        return cond.kind === "lessThan" ? relation < 0 : relation <= 0;
      }
      case "and":
      case "or": {
        const decisive = cond.kind === "or";
        const left = this.cond(cond.left, ctx);
        if (left === decisive) return decisive;
        const right = this.cond(cond.right, ctx);
        if (right === decisive) return decisive;
        return left instanceof Unknown ? left : right;
      }
      case "not": {
        const inner = this.cond(cond.cond, ctx);
        return inner instanceof Unknown ? inner : !inner;
      }
      case "isSet": {
        const value = this.expr(cond.target, ctx);
        if (value instanceof Unknown) return value;
        return value !== null && !(isList(value) && value.length === 0);
      }
      case "chance": {
        const value = this.expr(cond.value, ctx);
        if (value instanceof Unknown) return value;
        return typeof value === "number" && this.random() < value;
      }
      case "eventCancelled":
        return ctx.event?.cancelled ?? false;
      default:
        this.runNested(cond, ctx);
        return new Unknown(`the condition "${cond.kind}" is only known at run time`);
    }
  }

  // -----------------------------------------------------------------
  // Expressions
  // -----------------------------------------------------------------

  /** A repeatable stand-in for the server's unseeded randomness. */
  private random(): number {
    if (this.placing) {
      this.notes.add(
        "random values",
        "drawn from a fixed seed here; the server draws new ones, so the result will differ",
        undefined,
      );
    }
    // mulberry32
    this.randomState = (this.randomState + 0x6d2b79f5) | 0;
    let t = Math.imul(this.randomState ^ (this.randomState >>> 15), 1 | this.randomState);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  private expr(expr: Expr, ctx: Context): Value {
    switch (expr.kind) {
      case "string":
        return expr.value;
      case "number":
      case "boolean":
        return expr.value;
      // An item literal evaluates to its name in the engine, too.
      case "item":
        return expr.name;
      case "format":
        return this.format(expr.parts, ctx);

      case "tableGet": {
        const key = this.expr(expr.key, ctx);
        if (key instanceof Unknown) return key;
        const segment =
          expr.key.kind === "string" || expr.key.kind === "number"
            ? tableLiteralSegment(key)
            : tableRuntimeSegment(key);
        if (segment instanceof Unknown) return segment;
        const value = this.tables.get(expr.name.toLowerCase())?.get(segment);
        if (value !== undefined) return value;
        return expr.fallback === undefined ? null : this.expr(expr.fallback, ctx);
      }
      case "otherwise": {
        const value = this.expr(expr.value, ctx);
        if (value instanceof Unknown) return value;
        if (value !== null && !(Array.isArray(value) && value.length === 0)) return value;
        return this.expr(expr.fallback, ctx);
      }
      case "variable":
      case "localVariable": {
        const key = this.key(expr, ctx);
        return key instanceof Unknown ? key : this.storeOf(expr, ctx).get(key);
      }
      case "variableList":
      case "localVariableList": {
        const entries = this.storeOf(expr, ctx).entries(expr.name);
        if (entries instanceof Unknown) return entries;
        return entries.length === 0 ? null : entries.map(([, value]) => value);
      }
      case "listSize": {
        const { list } = expr;
        if (list.kind === "variableList" || list.kind === "localVariableList") {
          const entries = this.storeOf(list, ctx).entries(list.name);
          return entries instanceof Unknown ? entries : entries.length;
        }
        const value = this.expr(list, ctx);
        return value instanceof Unknown ? value : spread(value).length;
      }
      case "sortedList": {
        const value = this.expr(expr.list, ctx);
        if (value instanceof Unknown) return value;
        const values = [...spread(value)];
        if (values.length === 0) return null;
        if (values.every((v) => typeof v === "number")) return values.sort((a, b) => a - b);
        if (values.every((v) => typeof v === "string")) {
          return values.sort((a, b) => {
            const [x, y] = [a.toLowerCase(), b.toLowerCase()];
            return x < y ? -1 : x > y ? 1 : 0;
          });
        }
        return firstUnknown(...values);
      }
      case "loopValue":
        return ctx.loopValue;
      case "loopIndex":
        return ctx.loopIndex;
      case "loopPlayer":
        return ctx.loopPlayer;
      case "functionCall":
        return this.call(expr.name, expr.args, ctx);

      case "arith":
        return arithmetic(expr.op, this.expr(expr.left, ctx), this.expr(expr.right, ctx));
      case "math":
        return math(
          expr.fn,
          expr.args.map((arg) => this.expr(arg, ctx)),
        );
      case "randomNumber":
      case "randomInteger": {
        const min = this.expr(expr.min, ctx);
        const max = this.expr(expr.max, ctx);
        const unknown = firstUnknown(min, max);
        if (unknown !== null) return unknown;
        if (typeof min !== "number" || typeof max !== "number") return null;
        const [lo, hi] = min <= max ? [min, max] : [max, min];
        if (expr.kind === "randomNumber") return lo + this.random() * (hi - lo);
        const first = Math.ceil(lo);
        const last = Math.floor(hi);
        return first > last ? null : first + Math.floor(this.random() * (last - first + 1));
      }

      case "player":
      case "eventPlayer":
        return ctx.event?.player ?? null;
      case "victim":
      case "attacker":
      case "eventEntity":
      case "clickedEntity":
      case "hookedEntity":
      case "fishingHook":
      case "droppedItemEntity":
        return ctx.event?.other ?? null;
      case "eventLocation":
      case "pastEventLocation":
        return ctx.event === null ? null : this.here;
      case "eventBlock": {
        if (ctx.event === null) return null;
        if (this.here instanceof Unknown) return this.here;
        const [x, y, z] = blockOf(this.here);
        return { type: "block", x, y, z, world: this.here.world };
      }
      case "argument":
        if (ctx.args === null) {
          return unknownArgument(expr.index);
        }
        return ctx.args[expr.index - 1] ?? null;

      case "locationAt": {
        const x = this.expr(expr.x, ctx);
        const y = this.expr(expr.y, ctx);
        const z = this.expr(expr.z, ctx);
        const world: Value =
          expr.world === undefined
            ? { type: "world", name: MAIN_WORLD }
            : this.expr(expr.world, ctx);
        const unknown = firstUnknown(x, y, z, world);
        if (unknown !== null) return unknown;
        if (typeof x !== "number" || typeof y !== "number" || typeof z !== "number") return null;
        if (!isObject(world) || world.type !== "world") return null;
        return { type: "location", x, y, z, world: world.name };
      }
      case "locationOf": {
        const target = this.expr(expr.target, ctx);
        if (target instanceof Unknown) return target;
        if (!isObject(target)) return null;
        if (target.type === "entity") return this.position();
        if (target.type !== "block") return null;
        const { x, y, z, world } = target;
        return { type: "location", x: x + 0.5, y: y + 0.5, z: z + 0.5, world };
      }
      case "offsetLoc": {
        const at = this.expr(expr.location, ctx);
        const dx = this.expr(expr.dx, ctx);
        const dy = this.expr(expr.dy, ctx);
        const dz = this.expr(expr.dz, ctx);
        const unknown = firstUnknown(at, dx, dy, dz);
        if (unknown !== null) return unknown;
        if (!isLocation(at)) return null;
        if (typeof dx !== "number" || typeof dy !== "number" || typeof dz !== "number") return at;
        return { ...at, x: at.x + dx, y: at.y + dy, z: at.z + dz };
      }
      case "xOf":
      case "yOf":
      case "zOf": {
        const target = this.expr(expr.target, ctx);
        if (target instanceof Unknown) return target;
        if (!isLocation(target)) return null;
        return expr.kind === "xOf" ? target.x : expr.kind === "yOf" ? target.y : target.z;
      }
      case "blockAt": {
        const at = this.expr(expr.location, ctx);
        if (at instanceof Unknown) return at;
        if (!isLocation(at)) return null;
        const [x, y, z] = blockOf(at);
        return { type: "block", x, y, z, world: at.world };
      }
      case "relativeBlock":
        return this.relativeBlock(expr, ctx);
      case "world":
        return { type: "world", name: expr.name };
      case "worldOf": {
        const target = this.expr(expr.target, ctx);
        if (target instanceof Unknown) return target;
        if (!isObject(target)) return null;
        if (target.type === "entity") {
          const at = this.position();
          // Without --at the position is open, but the world is still assumed.
          if (at === this.here || !(at instanceof Unknown))
            return { type: "world", name: MAIN_WORLD };
          return at;
        }
        if (target.type !== "location" && target.type !== "block") return null;
        return { type: "world", name: target.world };
      }
      case "typeOf": {
        const target = this.expr(expr.target, ctx);
        if (!isObject(target) || (target.type !== "block" && target.type !== "item")) {
          return new Unknown("the type of this value is only known at run time");
        }
        const material = this.material(target);
        return typeof material === "string" ? material.replace(/_/g, " ") : material;
      }

      case "itemWithName":
      case "itemWithLore":
      case "itemWithAmount":
      case "itemWithModel":
      case "itemWithEnchantment": {
        const base = this.expr(expr.base, ctx);
        return typeof base === "string" ? { type: "item", name: base } : base;
      }
      case "customItem":
        return expr.baseItem === undefined
          ? new Unknown("a custom item is resolved by the build, not the preview")
          : { type: "item", name: expr.baseItem };

      case "cuboidShape":
      case "lineShape": {
        const from = this.expr(expr.from, ctx);
        const to = this.expr(expr.to, ctx);
        const unknown = firstUnknown(from, to);
        if (unknown !== null) return unknown;
        if (!isLocation(from) || !isLocation(to)) return null;
        const kind = expr.kind === "cuboidShape" ? "cuboid" : "line";
        return shapeValue({ kind, from: blockOf(from), to: blockOf(to) }, from.world);
      }
      case "sphereShape":
      case "cylinderShape": {
        const center = this.expr(expr.center, ctx);
        const radius = this.expr(expr.radius, ctx);
        const height = expr.kind === "cylinderShape" ? this.expr(expr.height, ctx) : 0;
        const unknown = firstUnknown(center, radius, height);
        if (unknown !== null) return unknown;
        if (!isLocation(center) || typeof radius !== "number") return null;
        if (typeof height !== "number") return null;
        const at = blockOf(center);
        return shapeValue(
          expr.kind === "sphereShape"
            ? { kind: "sphere", center: at, radius }
            : { kind: "cylinder", center: at, radius, height },
          center.world,
        );
      }
      case "uniformFill": {
        const material = this.material(this.expr(expr.item, ctx));
        if (material instanceof Unknown) return material;
        if (material === null) return null;
        return { type: "fill", fill: uniformFill(this.stateId(material)) };
      }
      case "mixFill": {
        const parts: { id: number; weight: number }[] = [];
        for (const { item, weight } of expr.entries) {
          const material = this.material(this.expr(item, ctx));
          if (material instanceof Unknown) return material;
          if (material !== null && weight > 0) parts.push({ id: this.stateId(material), weight });
        }
        return parts.length === 0 ? null : { type: "fill", fill: mixFill(parts, expr.seed) };
      }
      case "noiseFill": {
        const base = this.material(this.expr(expr.base, ctx));
        const spot = this.material(this.expr(expr.spot, ctx));
        if (base instanceof Unknown) return base;
        if (spot instanceof Unknown) return spot;
        if (base === null && spot === null) return null;
        const id = (material: string | null): number =>
          material === null ? -1 : this.stateId(material);
        const fill = noiseFill(id(base), id(spot), expr.scale, expr.amount, expr.seed);
        return { type: "fill", fill };
      }

      default:
        this.runNested(expr, ctx);
        return new Unknown(`the value of "${expr.kind}" is only known at run time`);
    }
  }

  private format(parts: readonly (string | Expr)[], ctx: Context): string | Unknown {
    let out = "";
    let unknown: Unknown | null = null;
    for (const part of parts) {
      if (unknown !== null) {
        if (typeof part !== "string") this.runNested({ kind: "format", parts: [part] }, ctx);
        continue;
      }
      const text = typeof part === "string" ? part : stringify(this.expr(part, ctx));
      if (text instanceof Unknown) unknown = text;
      else out += text;
    }
    return unknown ?? out;
  }

  private relativeBlock(expr: Extract<Expr, { kind: "relativeBlock" }>, ctx: Context): Value {
    let base = this.expr(expr.target, ctx);
    if (isObject(base) && base.type === "entity") base = this.position();
    const amount = this.expr(expr.amount, ctx);
    const unknown = firstUnknown(base, amount);
    if (unknown !== null) return unknown;
    if (!isObject(base) || (base.type !== "location" && base.type !== "block")) return null;
    // From the exact place, which is the center of a block. Without a number there is no step.
    const center = base.type === "block" ? 0.5 : 0;
    const n = typeof amount === "number" ? amount : 0;
    // Where it looks is not known here: a block without a facing faces south.
    const offsets = {
      above: [0, n, 0],
      below: [0, -n, 0],
      north: [0, 0, -n],
      south: [0, 0, n],
      east: [n, 0, 0],
      west: [-n, 0, 0],
      front: [0, 0, n],
      behind: [0, 0, -n],
    } as const;
    const [dx, dy, dz] = offsets[expr.direction];
    const [x, y, z] = blockOf({
      x: base.x + center + dx,
      y: base.y + center + dy,
      z: base.z + center + dz,
    });
    return { type: "block", x, y, z, world: base.world };
  }
}

function blockOf(at: { x: number; y: number; z: number }): Point {
  return [Math.floor(at.x), Math.floor(at.y), Math.floor(at.z)];
}

/** Shapes far outside the world would only waste time (and overflow section keys). */
function shapeValue(shape: Shape, world: string): Value {
  const points =
    shape.kind === "cuboid" || shape.kind === "line" ? [shape.from, shape.to] : [shape.center];
  const reach = "radius" in shape ? Math.max(0, shape.radius) : 0;
  const far = points.some(([x, , z]) => Math.max(Math.abs(x), Math.abs(z)) + reach > 30_000_000);
  if (far) return new Unknown("the shape reaches outside the world");
  return { type: "shape", shape, world };
}

export type { Bounds };
