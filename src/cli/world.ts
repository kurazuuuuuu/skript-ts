/**
 * `skript-ts world` — world migrations (docs/world-migration.md).
 *
 *   make <name>     draw the definition, run its checks, and write the
 *                   difference from the newest Ver. as the next one
 *   up [Ver.]       bring a running server's world to a Ver., forward or back
 *   status          list the Vers., and where the world is
 *   baseline <Ver.> record a Ver. for a world that already looks like it
 */
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import * as fs from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { WorldCanvas } from "../addons/world/canvas.js";
import { connectBlocks, type ConnectResult, type WorldReader } from "../addons/world/connect.js";
import { isWorldDefinition, type WorldDefinition } from "../addons/world/define.js";
import {
  diffWorlds,
  loadHistory,
  replay,
  writeMigration,
  type MigrationFile,
} from "../addons/world/migration.js";
import { findWorld, readWorld } from "../addons/world/region.js";
import { BLOCK_STATES } from "./block-states.js";
import { createProgress, type ProgressReporter } from "./progress.js";
import { findItemNameIssues } from "./type-names.js";

export const WORLD_USAGE = `  skript-ts world make <name> [--file <world.ts>] [--dir <migrations>] [--server-dir <dir>] [--json]
  skript-ts world up [Ver.] --server-dir <dir> [--file <world.ts>] [--dir <migrations>]
                   [--budget-ms <n>] [--from-scratch] [--json]
  skript-ts world status [--server-dir <dir>] [--file <world.ts>] [--dir <migrations>] [--json]
  skript-ts world baseline <Ver.> --server-dir <dir> [--file <world.ts>] [--dir <migrations>] [--json]`;

const POLL_MS = 100;
/** The engine looks for requests every half second. */
const ANSWER_TIMEOUT_MS = 15_000;
/** Longest silence while applying; flushing a large world to disk is the longest step. */
const SILENCE_TIMEOUT_MS = 180_000;

/** The Ver. a world is at, as the engine records it in the world's folder. */
export interface WorldState {
  version: number;
  hash: string;
  /** A migration that was started and did not finish. */
  pending?: { version: number; hash: string };
}

/** What the engine writes to `<id>.status.json`. */
export interface WorldStatus {
  state: "checking" | "applying" | "saving" | "done" | "failed";
  code?: string;
  error?: string;
  done?: number;
  total?: number;
  written?: number;
  millis?: number;
  world?: WorldState;
}

/** The engine turned a request down, or failed while applying it. */
export class WorldRequestError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

// --- make -------------------------------------------------------------

export interface MakeOptions {
  /** Look at the blocks around the drawing in the saved world of this server. */
  serverDir?: string | undefined;
  /** What was connected, or null with how many blocks were left because `connect` is off. */
  onConnect?: (result: ConnectResult | null, left: number) => void;
}

/** Draw, connect, check and diff; returns the new Ver., or null when nothing changed. */
export async function makeWorldVersion(
  definition: WorldDefinition,
  dir: string,
  name: string,
  options: MakeOptions = {},
): Promise<MigrationFile | null> {
  const history = loadHistory(dir);
  const previous = new WorldCanvas();
  for (const migration of history) replay(previous, migration);

  const canvas = new WorldCanvas(definition);
  await definition.draw(canvas);
  const { connect } = definition;
  const settings = typeof connect === "object" ? connect : {};
  const connects =
    connect !== undefined && connect !== false && history.length + 1 >= (settings.from ?? 1);
  let result: ConnectResult | null = null;
  let world: WorldReader | undefined;
  if (connects) {
    world = worldAround(definition.world, options.serverDir, history);
    result = connectBlocks(canvas, {
      world,
      previous,
      outside: settings.outside ?? true,
    });
  }
  // Before the checks: this is also when a computed base names its blocks.
  const migration = diffWorlds(
    previous,
    canvas,
    {
      version: history.length + 1,
      name,
      parent: history[history.length - 1]?.hash ?? "",
    },
    world === undefined ? undefined : result?.outside,
  );
  const problems = blockProblems(canvas.palette);
  for (const check of definition.checks ?? []) {
    try {
      problems.push(...((await check(canvas)) ?? []));
    } catch (err) {
      problems.push(err instanceof Error ? err.message : String(err));
    }
  }
  if (problems.length > 0) {
    throw new Error(`checks failed, no Ver. was made:\n  ${problems.join("\n  ")}`);
  }

  const made = migration === null ? null : writeMigration(dir, migration);
  // Last, because counting what is left connects it.
  options.onConnect?.(result, connects ? 0 : countApart(canvas));
  return made;
}

/** How many blocks would join, for a hint only: a `base` that fails beside the drawing is no error. */
function countApart(canvas: WorldCanvas): number {
  try {
    return connectBlocks(canvas).drawn;
  } catch {
    return 0;
  }
}

/** The blocks of the server, which has to be at the newest Ver.; undefined when none was named. */
function worldAround(
  world: string,
  serverDir: string | undefined,
  history: readonly MigrationFile[],
): WorldReader | undefined {
  if (serverDir === undefined) {
    const seen = history.find((migration) => migration.outside !== undefined);
    if (seen === undefined) return undefined;
    throw new Error(
      `Ver.${seen.version} was made with the blocks of the server in view; name the server again with --server-dir, or its neighbours would let go`,
    );
  }
  const { blocks, record } = findWorld(serverDir, world);
  let recorded: Partial<WorldState> = {};
  try {
    recorded = JSON.parse(readFileSync(record, "utf8"));
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
  }
  const newest = history[history.length - 1];
  if (recorded.pending !== undefined || (recorded.hash ?? "") !== (newest?.hash ?? "")) {
    throw new Error(
      `the world in ${serverDir} is not at Ver.${newest?.version ?? 0}, which the new Ver. starts from; run "world up" there first`,
    );
  }
  return readWorld(blocks);
}

/** What the server would refuse: names that are no blocks, and states a block does not take. */
function blockProblems(palette: readonly string[]): string[] {
  const statesOf = new Map<string, string>();
  for (const [states, blocks] of BLOCK_STATES) {
    for (const block of blocks.split(" ")) statesOf.set(block, states);
  }
  const unknown = new Set<string>();
  const problems: string[] = [];
  for (const text of palette.slice(1)) {
    const [name, written] = text.replace("]", "").split("[") as [string, string?];
    const states = statesOf.get(name);
    if (states === undefined) {
      unknown.add(name);
      continue;
    }
    const allowed = new Map(states.split(",").map((s) => s.split("=") as [string, string]));
    const seen = new Set<string>();
    for (const state of written?.split(",") ?? []) {
      const [key, value] = state.split("=") as [string, string];
      const values = allowed.get(key)?.split("|");
      if (values === undefined) {
        problems.push(`${text}: ${name} has no state "${key}"`);
      } else if (!values.includes(value)) {
        problems.push(`${text}: ${key} must be one of ${values.join(", ")}`);
      } else if (seen.has(key)) {
        problems.push(`${text}: ${key} is given twice`);
      }
      seen.add(key);
    }
  }
  for (const name of unknown) {
    const [issue] = findItemNameIssues({ kind: "item", name });
    const hint = (issue?.suggestions ?? []).map((s) => s.toLowerCase()).join(" / ");
    problems.push(
      issue === undefined
        ? `"${name}" is an item, not a block`
        : `no block named "${name}"${hint === "" ? "" : ` (did you mean ${hint}?)`}`,
    );
  }
  return problems;
}

// --- talking to the engine --------------------------------------------

/**
 * Hand the engine one request and follow its status file to the end.
 * Requests have files of their own, so two CLIs never mix up answers.
 */
export async function requestWorld(
  serverDir: string,
  request: Record<string, unknown>,
  options: { patch?: string; onStatus?: (status: WorldStatus) => void } = {},
): Promise<WorldStatus> {
  const dir = join(serverDir, "plugins", "skript-ts", "world");
  await fs.mkdir(dir, { recursive: true });
  const id = randomUUID();
  const requestPath = join(dir, `${id}.request.json`);
  const statusPath = join(dir, `${id}.status.json`);
  const patchPath = join(dir, `${id}.stsworld`);
  try {
    if (options.patch !== undefined) await fs.copyFile(options.patch, patchPath);
    await fs.writeFile(`${requestPath}.tmp`, JSON.stringify(request), "utf8");
    await fs.rename(`${requestPath}.tmp`, requestPath);

    let last = "";
    let lastChange = Date.now();
    for (;;) {
      await new Promise((r) => setTimeout(r, POLL_MS));
      let text: string | null = null;
      try {
        text = await fs.readFile(statusPath, "utf8");
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
      }
      if (text === null && last !== "") {
        throw new WorldRequestError(
          "restarted",
          "the server restarted midway; run the command again to finish",
        );
      }
      if (text === null || text === last) {
        const silent = Date.now() - lastChange;
        if (last === "" && silent > ANSWER_TIMEOUT_MS) {
          throw new WorldRequestError(
            "no-answer",
            "no answer from the server; check that it is running with a skript-ts engine that supports world migrations",
          );
        }
        if (silent > SILENCE_TIMEOUT_MS) {
          throw new WorldRequestError(
            "silent",
            "the server went silent; restart it and run the command again to finish",
          );
        }
        continue;
      }
      last = text;
      lastChange = Date.now();
      const status = JSON.parse(text) as WorldStatus;
      if (status.state === "failed") {
        throw new WorldRequestError(status.code ?? "", status.error ?? "the migration failed");
      }
      if (status.state === "done") return status;
      options.onStatus?.(status);
    }
  } finally {
    // The engine removes what it has read; the rest is ours to clear.
    for (const path of [requestPath, `${requestPath}.tmp`, statusPath, patchPath]) {
      await fs.rm(path, { force: true });
    }
  }
}

export async function readWorldState(serverDir: string, world: string): Promise<WorldState> {
  const status = await requestWorld(serverDir, { action: "status", world });
  return status.world as WorldState;
}

// --- up ---------------------------------------------------------------

export interface WorldStep {
  migration: MigrationFile;
  direction: "up" | "down";
}

/** The Ver. in the world's record whose file is not the one here, or null when all is well. */
function foreignVersion(state: WorldState, history: readonly MigrationFile[]): number | null {
  const recorded = [state, ...(state.pending ? [state.pending] : [])];
  const foreign = recorded.find((r) => r.version !== 0 && history[r.version - 1]?.hash !== r.hash);
  return foreign?.version ?? null;
}

const foreignMessage = (version: number): string =>
  `the file of the world's Ver.${version} is missing here or differs from the one that was applied; restore that file`;

/** What `world status` prints; `state` is null when no server was asked. */
export function statusLines(
  world: string,
  state: WorldState | null,
  history: readonly MigrationFile[],
): string[] {
  const foreign = state === null ? null : foreignVersion(state, history);
  const lines = history.map(({ version, name, changed, hash }) => {
    const here = state?.version === version && state.hash === hash;
    return `${here ? "→" : " "} Ver.${version}  ${name}  ${count(changed)} blocks`;
  });
  if (lines.length === 0) lines.push("No Vers. yet");
  if (state === null) return lines;
  lines.push(
    `World "${world}": ${state.version === 0 ? "nothing applied" : `Ver.${state.version}`}`,
  );
  if (foreign !== null) {
    lines.push(`Warning: ${foreignMessage(foreign)}`);
  } else if (state.pending) {
    lines.push(
      `Ver.${state.pending.version} is unfinished; unless it is being applied right now, run up again to finish it`,
    );
  }
  return lines;
}

/** The migrations that take a world from its state to `target`, in order. */
export function planSteps(
  state: WorldState,
  history: readonly MigrationFile[],
  target: number,
): WorldStep[] {
  if (target < 0 || target > history.length) {
    throw new Error(`there is no Ver.${target} (the newest is Ver.${history.length})`);
  }
  const foreign = foreignVersion(state, history);
  if (foreign !== null) throw new Error(foreignMessage(foreign));
  // An unfinished migration comes first, in whichever direction is wanted:
  // seen from "finished", going down undoes it; from "not started", up redoes it.
  let current = state.version;
  if (state.pending) {
    current = target >= state.pending.version ? state.pending.version - 1 : state.pending.version;
  }
  const steps: WorldStep[] = [];
  for (; current < target; current++) {
    steps.push({ migration: history[current] as MigrationFile, direction: "up" });
  }
  for (; current > target; current--) {
    steps.push({ migration: history[current - 1] as MigrationFile, direction: "down" });
  }
  return steps;
}

/** What to do about a Ver. the server refuses for what its file holds; running `up` again cannot help. */
export function refusalMessage(
  { migration, direction }: WorldStep,
  resumed: boolean,
  reason: string,
): string {
  const { version, path } = migration;
  if (resumed) {
    return (
      `Ver.${version} cannot be finished: ${reason}\n` +
      "An earlier run stopped partway, so some of its blocks may be in the world already. " +
      `Keep ${path}; finish it on the server version it was started on, or restore a backup of the world`
    );
  }
  if (direction === "down") {
    return `Ver.${version} cannot be undone, and none of it was: ${reason}`;
  }
  return (
    `Ver.${version} cannot be applied, and none of it was: ${reason}\n` +
    `If no server has it yet, delete ${path} and any newer files beside it, fix the definition, and make the Ver. again`
  );
}

export interface WorldUpResult {
  from: WorldState;
  version: number;
  steps: { version: number; direction: "up" | "down"; changed: number; millis: number }[];
}

export async function worldUp(options: {
  serverDir: string;
  world: string;
  history: readonly MigrationFile[];
  target?: number;
  budgetMs?: number;
  /** Build Ver.1 even where the world has no record but already looks like it. */
  fromScratch?: boolean;
  progress?: ProgressReporter;
}): Promise<WorldUpResult> {
  const { serverDir, world, history, progress } = options;
  const target = options.target ?? history.length;
  const from = await readWorldState(serverDir, world);
  const result: WorldUpResult = { from, version: target, steps: [] };
  for (const { migration, direction } of planSteps(from, history, target)) {
    const { version, name, changed } = migration;
    const stage = progress?.begin(
      direction === "up" ? `Up to Ver.${version} (${name})` : `Back to Ver.${version - 1}`,
    );
    let shown = -1;
    try {
      const status = await requestWorld(
        serverDir,
        {
          action: "apply",
          world,
          direction,
          ...(options.budgetMs !== undefined ? { budgetMs: options.budgetMs } : {}),
          ...(options.fromScratch === true ? { fromScratch: true } : {}),
        },
        {
          patch: migration.path,
          onStatus: ({ state, done = 0, total = 0 }) => {
            if (state === "saving") stage?.update("saving the world");
            const percent = total === 0 ? 0 : Math.floor((done * 100) / total);
            // A line per tenth is enough when lines pile up in a log.
            if (state !== "applying" || Math.floor(percent / 10) === Math.floor(shown / 10)) return;
            shown = percent;
            stage?.update(`${percent}%  ${count(done)} / ${count(total)} blocks`);
          },
        },
      );
      result.steps.push({ version, direction, changed, millis: status.millis ?? 0 });
      stage?.finish("passed", `${count(changed)} blocks`);
    } catch (err) {
      stage?.finish("failed");
      if (err instanceof WorldRequestError && err.code === "built") {
        throw new WorldRequestError(
          err.code,
          `nothing was written: ${err.message}\n` +
            "If the world is built already, record the Ver. it is at: skript-ts world baseline <Ver.>\n" +
            "If it is new and its terrain only happens to match, or to write every drawn block again over what players changed: skript-ts world up --from-scratch",
        );
      }
      if (err instanceof WorldRequestError && (err.code === "block" || err.code === "height")) {
        // Only the first step can be one that an earlier run left unfinished.
        const resumed = result.steps.length === 0 && from.pending !== undefined;
        throw new WorldRequestError(
          err.code,
          refusalMessage({ migration, direction }, resumed, err.message),
        );
      }
      throw err;
    }
  }
  return result;
}

const count = (n: number): string => n.toLocaleString("en-US");

// --- command line -----------------------------------------------------

interface WorldArgs {
  action: "make" | "up" | "status" | "baseline";
  operand: string | null;
  file: string;
  dir: string | null;
  serverDir: string | null;
  budgetMs: number | null;
  fromScratch: boolean;
  json: boolean;
}

function parseWorldArgs(argv: readonly string[]): WorldArgs {
  const usage = `usage:\n${WORLD_USAGE}`;
  const [action, ...rest] = argv;
  if (action !== "make" && action !== "up" && action !== "status" && action !== "baseline") {
    throw new Error(`unknown world action: ${action ?? "(none)"}\n${usage}`);
  }
  const args: WorldArgs = {
    action,
    operand: null,
    file: "world.ts",
    dir: null,
    serverDir: null,
    budgetMs: null,
    fromScratch: false,
    json: false,
  };
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i] as string;
    const value = (): string => {
      const v = rest[++i];
      if (v === undefined) throw new Error(`missing value for ${arg}\n${usage}`);
      return v;
    };
    if (arg === "--file") args.file = value();
    else if (arg === "--dir") args.dir = value();
    else if (arg === "--server-dir") args.serverDir = value();
    else if (arg === "--budget-ms") args.budgetMs = wholeNumber(value());
    else if (arg === "--from-scratch" && action === "up") args.fromScratch = true;
    else if (arg === "--json") args.json = true;
    else if (!arg.startsWith("--") && args.operand === null && action !== "status") {
      args.operand = arg;
    } else throw new Error(`unknown option: ${arg}\n${usage}`);
  }
  if (args.operand === null && action === "make") {
    throw new Error(`name the Ver.: skript-ts world make "taller tower"`);
  }
  if (args.operand === null && action === "baseline") {
    throw new Error("say which Ver. to record: skript-ts world baseline 1");
  }
  if (args.serverDir === null && (action === "up" || action === "baseline")) {
    throw new Error(`world ${action} requires an explicit --server-dir (it changes a live server)`);
  }
  return args;
}

/** `2`, `Ver.2` and `ver2` all name Ver.2. */
function parseVersion(text: string): number {
  return wholeNumber(text.replace(/^ver\.?/i, ""));
}

function wholeNumber(text: string): number {
  if (!/^\d+$/.test(text)) throw new Error(`invalid number: ${text}`);
  return Number(text);
}

async function loadDefinition(file: string): Promise<WorldDefinition> {
  if (!existsSync(file)) {
    throw new Error(`no world definition at ${file} (use --file to name one)`);
  }
  const module = (await import(pathToFileURL(file).href)) as Record<string, unknown>;
  const found = [...new Set(Object.values(module).filter(isWorldDefinition))];
  if (found.length !== 1) {
    throw new Error(`${file}: export exactly one defineWorld(...), found ${found.length}`);
  }
  return found[0] as WorldDefinition;
}

export async function runWorldCommand(argv: readonly string[], rootDir: string): Promise<number> {
  const args = parseWorldArgs(argv);
  const startedAt = Date.now();
  const print = console.log.bind(console);
  // As in verify: under --json, stdout holds one JSON document and nothing else.
  if (args.json) console.log = console.error;
  const stream = args.json ? process.stderr : process.stdout;
  const progress = createProgress({ stream, tty: stream.isTTY === true });

  const finish = (fields: Record<string, unknown>, lines: readonly string[]): void => {
    if (args.json) {
      const { action } = args;
      const durationMs = Date.now() - startedAt;
      print(JSON.stringify({ command: "world", action, ok: true, durationMs, ...fields }, null, 2));
    } else {
      for (const line of lines) print(line);
    }
  };

  try {
    const file = resolve(rootDir, args.file);
    const definition = await loadDefinition(file);
    const dir =
      args.dir === null ? file.replace(/\.[^./\\]+$/, ".migrations") : resolve(rootDir, args.dir);

    if (args.action === "make") {
      const stage = progress.begin("Make");
      const serverDir = args.serverDir === null ? undefined : resolve(rootDir, args.serverDir);
      const notes: string[] = [];
      let connected: { drawn: number; outside: number } | undefined;
      let unconnected = 0;
      let made: MigrationFile | null;
      try {
        made = await makeWorldVersion(definition, dir, args.operand as string, {
          serverDir,
          onConnect: (result, left) => {
            if (result !== null) {
              connected = { drawn: result.drawn, outside: result.outside.length };
              if (result.drawn + result.outside.length === 0) return;
              notes.push(
                `Connected ${count(connected.drawn)} drawn blocks, and changed ${count(connected.outside)} outside the drawing to join them`,
              );
            } else if (left > 0) {
              unconnected = left;
              notes.push(
                `${count(left)} blocks such as fences, walls and panes do not join their neighbours; see "connect" in docs/reference/world-migrations.md`,
              );
            }
          },
        });
        stage.finish("passed", made === null ? "no changes" : `${count(made.changed)} blocks`);
      } catch (err) {
        stage.finish("failed");
        throw err;
      }
      const bytes = made === null ? 0 : readFileSync(made.path).length;
      finish(
        made === null
          ? { version: null, connected, unconnected }
          : {
              version: made.version,
              changed: made.changed,
              bytes,
              path: made.path,
              connected,
              unconnected,
            },
        [
          made === null
            ? "Nothing differs from the newest Ver., so none was made"
            : `Ver.${made.version} (${made.name}): ${made.path}, ${count(bytes)} bytes`,
          ...notes,
        ],
      );
      return 0;
    }

    const history = loadHistory(dir);
    const { world } = definition;
    const serverDir = args.serverDir === null ? null : resolve(rootDir, args.serverDir);
    if (serverDir !== null && !existsSync(join(serverDir, "server.properties"))) {
      throw new Error(`not a server directory: ${serverDir}`);
    }

    if (args.action === "up" && history.length === 0) {
      throw new Error(
        `no migration files in ${dir}; name another folder with --dir, or make the first Ver. with "skript-ts world make <name>"`,
      );
    }

    if (args.action === "status") {
      const state = serverDir === null ? null : await readWorldState(serverDir, world);
      const versions = history.map(({ version, name, changed, path }) => ({
        version,
        name,
        changed,
        file: basename(path),
      }));
      const foreign = state === null ? null : foreignVersion(state, history);
      finish({ world, state, foreign, versions }, statusLines(world, state, history));
      return 0;
    }

    if (args.action === "baseline") {
      const version = parseVersion(args.operand as string);
      const migration = history[version - 1];
      if (migration === undefined) throw new Error(`there is no Ver.${version}`);
      const { hash } = migration;
      await requestWorld(serverDir as string, { action: "baseline", world, version, hash });
      finish({ version }, [`Recorded the world as Ver.${version}, without changing blocks`]);
      return 0;
    }

    const result = await worldUp({
      serverDir: serverDir as string,
      world,
      history,
      progress,
      ...(args.operand !== null ? { target: parseVersion(args.operand) } : {}),
      ...(args.budgetMs !== null ? { budgetMs: args.budgetMs } : {}),
      fromScratch: args.fromScratch,
    });
    finish({ ...result }, [
      result.steps.length === 0
        ? `The world is already at Ver.${result.version}`
        : `The world is now at Ver.${result.version}`,
    ]);
    return 0;
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    if (args.json) {
      const code = err instanceof WorldRequestError ? { code: err.code } : {};
      print(
        JSON.stringify(
          { command: "world", action: args.action, ok: false, ...code, error },
          null,
          2,
        ),
      );
    } else {
      console.error(error);
    }
    return 1;
  }
}
