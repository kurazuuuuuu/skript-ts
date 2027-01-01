/** Runs the program on one server, under Skript or under the engine, and collects what it says. */
import { spawnSync } from "node:child_process";
import { appendFileSync, cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { createBot } from "mineflayer";
import { installEngine, uninstallEngine } from "../../src/cli/engine.js";
import { SandboxServer } from "../../src/cli/server.js";
import { SkriptLogParser } from "../../src/cli/skript-log.js";
import { emitWithMap } from "../../src/emit.js";
import { emitIr } from "../../src/ir.js";
import type { Probe, Program } from "./program.js";
import { styledText } from "./chat.js";

export type Mode = "skript" | "engine";

/** What one combination gave. "-" is no result, "!" means that the script was aborted there. */
export type Results = Record<string, string>;

export interface Outcome {
  /** The same program twice: what differs between them is not a difference between the runtimes. */
  passes: [Results, Results];
  /** Lines Skript did not understand, by line number. */
  errors: { line: number; message: string }[];
  /** Exceptions and warnings in the server log. */
  exceptions: string[];
}

export const cell = (probe: number, row: number, column: number): string =>
  `${probe}:${row}:${column}`;

const BOT = "ParityBot";
/** More aborts than this in one probe tell nothing new. */
const MAX_ABORTS = 60;

export interface Options {
  rootDir: string;
  serverDir: string;
  javaPath: string;
  log: (line: string) => void;
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();
      probe.close(() => resolve(typeof address === "object" && address ? address.port : 0));
    });
  });
}

function provision(options: Options, port: number): void {
  const result = spawnSync("bash", [".github/scripts/verify-sandbox.sh"], {
    cwd: options.rootDir,
    env: { ...process.env, SANDBOX_DIR: options.serverDir, SANDBOX_PORT: String(port) },
    encoding: "utf8",
  });
  if (result.status !== 0) throw new Error(`no server to run on:\n${result.stderr}`);
  // Nothing of an earlier run: not its world, not its variables.
  for (const name of ["world", "ops.json", "plugins/Skript", "plugins/skript-ts/scripts"]) {
    rmSync(join(options.serverDir, name), { recursive: true, force: true });
  }
  for (const name of ["variables.json", "variables.db"]) {
    rmSync(join(options.serverDir, "plugins/skript-ts", name), { force: true });
  }
  // Paper kicks who sends 500 packets a second, as the bot does on a fast server.
  appendFileSync(
    join(options.serverDir, "config/paper-global.yml"),
    "packet-limiter:\n  all-packets:\n    interval: -1.0\n    max-packet-rate: -1.0\n",
  );
}

function deploy(options: Options, mode: Mode, program: Program): void {
  const scripts = join(
    options.serverDir,
    mode === "skript" ? "plugins/Skript/scripts" : "plugins/skript-ts/scripts",
  );
  mkdirSync(scripts, { recursive: true });
  if (mode === "skript") {
    uninstallEngine(options.rootDir, options.serverDir);
    writeFileSync(join(scripts, "parity.sk"), emitWithMap(program.script).code);
  } else {
    installEngine(options.rootDir, options.serverDir);
    writeFileSync(join(scripts, "parity.ir.json"), emitIr(program.script));
  }
}

/** The bot: sends one command at a time and hands over what comes back. */
class Client {
  private readonly bot: ReturnType<typeof createBot>;
  private heard: string[] = [];
  private pings = 0;
  private waiting: { mark: string; resolve: () => void } | null = null;
  private failure: Error | null = null;
  private onFailure: ((error: Error) => void) | null = null;

  constructor(port: number) {
    this.bot = createBot({
      host: "127.0.0.1",
      port,
      username: BOT,
      version: "1.21.11",
      auth: "offline",
      hideErrors: true,
      physicsEnabled: false,
    });
    const fail = (error: Error): void => {
      this.failure ??= error;
      this.onFailure?.(this.failure);
    };
    this.bot.on("error", fail);
    this.bot.on("kicked", (reason) => fail(new Error(`kicked: ${JSON.stringify(reason)}`)));
    this.bot.on("end", (reason) => fail(new Error(`disconnected: ${reason}`)));
    const client = this.bot._client as unknown as {
      on(event: "system_chat", listener: (packet: { content: unknown }) => void): void;
    };
    client.on("system_chat", ({ content }) => {
      const text = styledText(content);
      if (text.startsWith("@")) this.heard.push(text);
      if (this.waiting !== null && text.includes(this.waiting.mark)) this.waiting.resolve();
    });
  }

  spawned(): Promise<void> {
    return this.orFailure(new Promise((resolve) => this.bot.once("spawn", () => resolve())));
  }

  private async orFailure<T>(promise: Promise<T>): Promise<T> {
    if (this.failure !== null) throw this.failure;
    try {
      return await Promise.race([
        promise,
        new Promise<never>((_, reject) => {
          this.onFailure = reject;
        }),
      ]);
    } finally {
      this.onFailure = null;
    }
  }

  /** Everything the command said. `/me` after it answers when it is over, however it ended. */
  async run(command: string): Promise<string[]> {
    this.heard = [];
    const mark = `ping ${++this.pings}.`;
    const answered = new Promise<void>((resolve) => {
      this.waiting = { mark, resolve };
    });
    this.bot.chat(`/${command}`);
    this.bot.chat(`/tellraw @s "${mark}"`);
    await this.orFailure(answered);
    this.waiting = null;
    return this.heard;
  }

  /** Throws away the only thing the bot has, and waits until the script says so. */
  async drop(): Promise<void> {
    const dropped = new Promise<void>((resolve) => {
      this.waiting = { mark: "@dropped", resolve };
    });
    let [item] = this.bot.inventory.items();
    for (let i = 0; i < 200 && item === undefined; i++) {
      await sleep(100);
      [item] = this.bot.inventory.items();
    }
    if (item === undefined) throw new Error("the bot was not given anything to drop");
    await this.bot.tossStack(item);
    await this.orFailure(dropped);
    this.waiting = null;
  }

  close(): void {
    this.bot.removeAllListeners("end");
    this.bot.quit();
  }
}

async function runProbe(client: Client, index: number, probe: Probe, into: Results): Promise<void> {
  const rows = probe.rows.length;
  const columns = probe.columns.length;
  let row = 0;
  let column = 0;
  const run = async (all: 0 | 1): Promise<{ row: number; column: number }> => {
    const at = { row, column };
    for (const line of await client.run(
      `${probe.command} ${probe.number} ${row} ${column} ${all}`,
    )) {
      const match = /^@(\d+)\|(\d+)\|(done$|(\d+)\|)([^]*)$/.exec(line);
      if (match === null || Number(match[1]) !== probe.number) continue;
      if (match[3] === "done") {
        at.row = Number(match[2]);
        at.column = 0;
      } else {
        at.row = Number(match[2]) - 1;
        at.column = Number(match[4]);
        into[cell(index, at.row + 1, at.column)] = match[5] as string;
      }
    }
    return at;
  };
  for (let aborts = 0; row < rows; aborts++) {
    let reached = await run(0);
    if (reached.row >= rows) return;
    // Something ended the script. Say every step from the last finished row to see where.
    if (reached.column > 0) reached = { row: reached.row, column: 0 };
    if (reached.row > row) column = 0;
    row = reached.row;
    reached = await run(1);
    if (reached.row >= rows) return;
    row = reached.row;
    column = reached.column + 1;
    into[cell(index, row + 1, column)] = "!";
    if (column >= columns) {
      row++;
      column = 0;
    }
    if (aborts >= MAX_ABORTS) {
      into[`${index}:stopped`] = `${row + 1}:${column + 1}`;
      return;
    }
  }
}

export async function runMode(options: Options, mode: Mode, program: Program): Promise<Outcome> {
  const { log } = options;
  const port = await freePort();
  provision(options, port);
  deploy(options, mode, program);
  const parser = new SkriptLogParser();
  const exceptions = new Map<string, number>();
  const server = new SandboxServer({
    serverDir: options.serverDir,
    javaPath: options.javaPath,
    onLine(line) {
      parser.feed(line);
      const exception = /\b[\w.$]+(?:Exception|Error)(?=:|\s|$).*/.exec(line)?.[0];
      if (exception !== undefined) {
        exceptions.set(exception, (exceptions.get(exception) ?? 0) + 1);
      }
    },
  });
  let client: Client | null = null;
  const started = Date.now();
  const since = (): string => `${((Date.now() - started) / 1000).toFixed(0)}s`;
  const console = async (...commands: string[]): Promise<void> => {
    for (const command of commands) server.sendCommand(command);
    await sleep(500);
  };
  try {
    server.start();
    await server.waitForLine(/Done \([0-9.]+s\)!/, 300_000);
    log(`${mode}: server up after ${since()}`);
    await console(
      "difficulty easy",
      "gamerule advance_time false",
      "gamerule advance_weather false",
      "gamerule spawn_mobs false",
      "time set midnight", // zombies burn by day
      "weather clear",
      `op ${BOT}`,
    );
    client = new Client(port);
    await client.spawned();
    await console(
      `gamemode survival ${BOT}`,
      `tp ${BOT} 0.5 -60 0.5 0 0`,
      "setblock 6 -60 6 chest",
      `give ${BOT} dirt`,
      "gamerule send_command_feedback false",
    );
    await client.drop();
    const setup = await client.run("paritysetup Nobody");
    if (!setup.includes("@ready")) throw new Error(`${mode}: could not prepare the values`);
    await console("kill @e[type=pig]");
    await sleep(2_000);
    const passes: Results[] = [];
    for (let pass = 0; pass < 2; pass++) {
      const results: Results = {};
      for (const [index, probe] of program.probes.entries()) {
        await runProbe(client, index, probe, results);
      }
      passes.push(results);
      log(`${mode}: pass ${pass + 1} done after ${since()}`);
    }
    return {
      passes: passes as [Results, Results],
      errors: parser.errors.map(({ skLine, message }) => ({ line: skLine, message })),
      exceptions: [...exceptions].map(([text, count]) => `${count}x ${text}`),
    };
  } catch (error) {
    throw new Error(`${mode}: ${(error as Error).message}\n${server.tail(30)}`, { cause: error });
  } finally {
    client?.close();
    await server.stop(60_000);
    const latest = join(options.serverDir, "logs/latest.log");
    if (existsSync(latest)) cpSync(latest, join(options.serverDir, `parity-${mode}.log`));
  }
}
