/**
 * The console commands a preview understands: `setblock` and
 * `fill`, in the syntax of Minecraft 1.21.11.
 */
import { AIR_ID, MAX_Y, MIN_Y, inWorld, type BlockState, type VoxelMap } from "./voxels.js";
import { corners, type Point } from "./region.js";
import { updateConnections } from "./connect.js";

export type BlockCommand =
  | { kind: "setblock"; at: Point; block: BlockState; mode: SetblockMode }
  | {
      kind: "fill";
      from: Point;
      to: Point;
      block: BlockState;
      mode: FillMode;
      /** Only blocks matching this are replaced. */
      filter: BlockState | null;
      keep: boolean;
    };

type SetblockMode = "replace" | "destroy" | "keep" | "strict";
type FillMode = "replace" | "destroy" | "hollow" | "outline" | "strict";

export type ParsedCommand =
  | BlockCommand
  /** A command that places no blocks and draws nothing. */
  | { kind: "irrelevant" }
  | { kind: "unsupported"; reason: string };

/** Vanilla commands that change nothing a preview could show. */
const IRRELEVANT: ReadonlySet<string> = new Set(
  (
    "advancement attribute ban ban-ip banlist bossbar clear damage data " +
    "defaultgamemode deop dialog difficulty effect enchant experience fetchprofile forceload " +
    "gamemode gamerule give help jfr kick kill list locate me msg op pardon pardon-ip perf " +
    "playsound plugins publish random recipe save-all save-off save-on say scoreboard seed " +
    "setidletimeout setworldspawn spawnpoint spectate spreadplayers stop stopsound " +
    "stopwatch tag team teammsg teleport tell tellraw tick time title tm tp transfer trigger " +
    "version w waypoint weather whitelist worldborder xp"
  ).split(" "),
);

/** Known commands that may place blocks or draw something, also by running other code. */
const BUILDING: ReadonlySet<string> = new Set(
  (
    "clone datapack debug execute fill fillbiome function item loot place reload return ride " +
    "rotate schedule setblock skript-ts summon"
  ).split(" "),
);

/** Commands that move players or entities, or run code that may. */
const MOVING: ReadonlySet<string> = new Set(
  "datapack debug function kill reload ride schedule spectate spreadplayers teleport tp".split(" "),
);

/** The gamerule default a single `fill` may not exceed. */
export const FILL_LIMIT = 32768;

/** The command's name, without a leading slash or the `minecraft:` namespace. */
export function commandName(command: string): string {
  const [word = ""] = command.trim().replace(/^\//, "").split(/\s/, 1);
  return word.replace(/^minecraft:/, "").toLowerCase();
}

/** The command that runs in the end: `execute … run x` and `return run x` issue `x`. */
export function issuedCommand(command: string): string {
  const name = commandName(command);
  const inner = /\srun\s+(.*)$/s.exec(command)?.[1];
  return (name === "execute" || name === "return") && inner !== undefined
    ? issuedCommand(inner)
    : command;
}

/** Does Minecraft itself define this command? The others belong to scripts and plugins. */
export function isVanilla(name: string): boolean {
  return name === "" || IRRELEVANT.has(name) || BUILDING.has(name);
}

/**
 * May this command, or one that starts like this, move a player or
 * entity? `data` moves an entity whose `Pos` it writes; reading, and
 * writing to a storage or block, moves nothing.
 */
export function mayMove(command: string): boolean {
  const issued = issuedCommand(command);
  if (issued !== command && /\sstore\s+\S+\s+entity\s/.test(command)) return true;
  const name = commandName(issued);
  if (name !== "data") return MOVING.has(name);
  const [, verb, target] = issued.trim().split(/\s+/);
  return verb !== "get" && target !== "storage" && target !== "block";
}

/** Does the command of this name change nothing a preview could show? */
export function isIrrelevant(name: string): boolean {
  return IRRELEVANT.has(name);
}

export function parseCommand(command: string): ParsedCommand {
  const name = commandName(command);
  if (name === "" || isIrrelevant(name)) return { kind: "irrelevant" };
  if (name !== "setblock" && name !== "fill") {
    return { kind: "unsupported", reason: `console command "${name}" is not evaluated` };
  }
  const words = splitArguments(command).slice(1);
  try {
    return name === "setblock" ? parseSetblock(words) : parseFill(words);
  } catch (error) {
    if (!(error instanceof CommandProblem)) throw error;
    return { kind: "unsupported", reason: error.message };
  }
}

class CommandProblem extends Error {}

function problem(message: string): never {
  throw new CommandProblem(message);
}

function parseSetblock(words: readonly string[]): ParsedCommand {
  const [x, y, z, block, mode = "replace", ...rest] = words;
  if (block === undefined || rest.length > 0) problem("setblock is malformed");
  if (mode !== "replace" && mode !== "destroy" && mode !== "keep" && mode !== "strict") {
    problem(`setblock has no mode "${mode}"`);
  }
  return { kind: "setblock", at: position(x, y, z), block: parseBlock(block), mode };
}

function parseFill(words: readonly string[]): ParsedCommand {
  const block = words[6];
  if (block === undefined) problem("fill is malformed");
  const from = position(words[0], words[1], words[2]);
  const to = position(words[3], words[4], words[5]);
  let rest = words.slice(7);
  let filter: BlockState | null = null;
  let keep = false;
  if (rest[0] === "replace" && rest[1] !== undefined) {
    if (rest[1].startsWith("#")) problem(`fill filters on the block tag ${rest[1]}`);
    filter = parseBlock(rest[1]);
    rest = rest.slice(2);
  } else if (rest[0] === "keep") {
    keep = true;
    rest = rest.slice(1);
  } else if (rest[0] === "replace") {
    rest = rest.slice(1);
  }
  const [mode = "replace", ...extra] = rest;
  const plain = mode === "replace" && rest.length === 0;
  if (
    extra.length > 0 ||
    (keep && !plain) ||
    !(plain || mode === "destroy" || mode === "hollow" || mode === "outline" || mode === "strict")
  ) {
    problem("fill is malformed");
  }
  return { kind: "fill", from, to, block: parseBlock(block), mode, filter, keep };
}

/** Split on whitespace outside brackets, braces and quotes. */
function splitArguments(command: string): string[] {
  const out: string[] = [];
  let word = "";
  let depth = 0;
  let quote = "";
  for (let i = 0; i < command.length; i++) {
    const c = command[i] as string;
    if (quote !== "") {
      if (c === "\\") word += c + (command[++i] ?? "");
      else {
        if (c === quote) quote = "";
        word += c;
      }
      continue;
    }
    if (depth === 0 && /\s/.test(c)) {
      if (word !== "") out.push(word);
      word = "";
      continue;
    }
    if (depth > 0 && (c === '"' || c === "'")) quote = c;
    else if (c === "[" || c === "{") depth++;
    else if (c === "]" || c === "}") depth--;
    word += c;
  }
  if (word !== "") out.push(word);
  return out;
}

function position(...words: readonly (string | undefined)[]): Point {
  const numbers = words.map((word) => {
    if (word === undefined) return problem("coordinates are missing");
    if (/^[~^]/.test(word)) return problem("coordinates relative to the console (~ or ^)");
    if (!/^-?\d+$/.test(word)) return problem(`"${word}" is not a block coordinate`);
    return Number(word);
  });
  const at = numbers as unknown as Point;
  if (!inWorld(...at)) problem(`${at.join(" ")} is outside the world, so the command fails`);
  return at;
}

/** `minecraft:oak_stairs[facing=east]{nbt}`; NBT does not change how a block looks here. */
export function parseBlock(text: string): BlockState {
  const m = /^(?:minecraft:)?([a-z0-9_]+)(?:\[([^\]]*)\])?(?:\{.*\})?$/s.exec(text.trim());
  if (m === null) return problem(`"${text}" is not a vanilla block`);
  const props: Record<string, string> = {};
  for (const pair of (m[2] ?? "").split(",")) {
    if (pair.trim() === "") continue;
    const [key, value] = pair.split("=").map((s) => s.trim());
    if (key === undefined || value === undefined || value === "") {
      return problem(`"${text}" has a malformed block state`);
    }
    props[key] = value;
  }
  return { name: m[1] as string, props };
}

/** Defaults of the properties a filter is likely to name, for blocks written without them. */
function defaultProperty(name: string, property: string): string | null {
  switch (property) {
    case "facing":
      return "north";
    case "axis":
      return "y";
    case "half":
      return /_door$|sunflower|lilac|rose_bush|peony|tall_|large_fern|pitcher/.test(name)
        ? "lower"
        : "bottom";
    case "type":
      return name.endsWith("_slab") ? "bottom" : "single";
    case "shape":
      return name.endsWith("rail") ? "north_south" : "straight";
    case "hinge":
      return "left";
    case "north":
    case "south":
    case "east":
    case "west":
      return name.endsWith("_wall") ? "none" : "false";
    case "layers":
      return "1";
    case "level":
      return "0";
    case "open":
    case "powered":
    case "waterlogged":
    case "hanging":
      return "false";
    default:
      return null;
  }
}

function matches(state: BlockState, filter: BlockState): boolean {
  return (
    state.name === filter.name &&
    Object.entries(filter.props).every(
      ([key, value]) => (state.props[key] ?? defaultProperty(state.name, key)) === value,
    )
  );
}

export interface CommandOutcome {
  /** Set when a real server would reject the command. */
  rejected?: string;
  /** Positions compared against a filter that nothing in the preview had written. */
  assumedAir: number;
}

export function runBlockCommand(map: VoxelMap, command: BlockCommand): CommandOutcome {
  const palette = map.palette;
  const id = palette.id(command.block);
  if (command.kind === "setblock") {
    const [x, y, z] = command.at;
    const keep = command.mode === "keep";
    const current = map.get(x, y, z);
    if (keep && !palette.isAir(current)) return { assumedAir: 0 };
    map.set(x, y, z, id);
    if (command.mode !== "strict") updateConnections(map, x, y, z, true);
    return { assumedAir: keep && current === 0 ? 1 : 0 };
  }

  const [lo, hi] = corners(command.from, command.to);
  const volume = (hi[0] - lo[0] + 1) * (hi[1] - lo[1] + 1) * (hi[2] - lo[2] + 1);
  if (volume > FILL_LIMIT) {
    return {
      rejected: `fill covers ${volume} blocks, over the server's limit of ${FILL_LIMIT}, so it fails`,
      assumedAir: 0,
    };
  }
  const { filter, keep, mode } = command;
  const accepts = new Map<number, boolean>();
  const accepted = (current: number): boolean => {
    if (keep) return palette.isAir(current);
    if (filter === null) return true;
    let ok = accepts.get(current);
    if (ok === undefined) {
      ok = matches(palette.states[current] as BlockState, filter);
      accepts.set(current, ok);
    }
    return ok;
  };
  let assumedAir = 0;
  const written: number[] = [];
  for (let y = lo[1]; y <= hi[1]; y++) {
    for (let z = lo[2]; z <= hi[2]; z++) {
      for (let x = lo[0]; x <= hi[0]; x++) {
        const edge =
          x === lo[0] || x === hi[0] || y === lo[1] || y === hi[1] || z === lo[2] || z === hi[2];
        if (mode === "outline" && !edge) continue;
        const current = map.get(x, y, z);
        if (current === 0 && (keep || filter !== null)) assumedAir++;
        if (!accepted(current)) continue;
        map.set(x, y, z, mode === "hollow" && !edge ? AIR_ID : id);
        written.push(x, y, z);
      }
    }
  }
  // Neighbour shapes settle only after the whole box is placed.
  if (mode !== "strict") {
    for (let i = 0; i < written.length; i += 3) {
      updateConnections(
        map,
        written[i] as number,
        written[i + 1] as number,
        written[i + 2] as number,
        true,
      );
    }
  }
  return { assumedAir };
}

/** The part of a column a server would accept, for messages. */
export const BUILD_HEIGHT = `${MIN_Y}..${MAX_Y}`;
