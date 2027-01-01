import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type BehaviorContext, createBehaviorContext } from "../../src/behavior.js";
import { SandboxServer } from "../../src/cli/server.js";

// For the suites of examples/actors.ts and examples/actormobs.ts. They restart and kill the
// server, so each boots one of its own next to the sandbox: same jars, a
// temporary folder, a free port. The chunk of the actors is loaded and
// unloaded with /forceload; nobody is online.

export const SMITH = "actor-smith";
export const HAG = "actor-hag";

export function expect(what: string, got: unknown, want: unknown): void {
  if (got !== want) throw new Error(`${what}: expected ${String(want)}, got ${String(got)}`);
}

const freePort = (): Promise<number> =>
  new Promise((resolve, reject) => {
    const probe = createServer();
    probe.on("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();
      const port = typeof address === "object" && address !== null ? address.port : 0;
      probe.close(() => resolve(port));
    });
  });

export async function actorServer(t: BehaviorContext, sample = "actors", at = 6008) {
  const dir = mkdtempSync(join(tmpdir(), "skript-ts-actors-"));
  const scripts = join("plugins", "skript-ts", "scripts");
  mkdirSync(join(dir, scripts), { recursive: true });
  for (const name of ["paper.jar", "libraries", "cache", "versions"]) {
    const source = join(t.serverDir, name);
    if (existsSync(source)) symlinkSync(source, join(dir, name));
  }
  const engineJar = join("plugins", "skript-ts.jar");
  const installEngine = (): void =>
    copyFileSync(join(t.serverDir, engineJar), join(dir, engineJar));
  installEngine();
  const program = join(scripts, `${sample}.ir.json`);
  const installProgram = (): void => copyFileSync(join(t.serverDir, program), join(dir, program));
  installProgram();
  const port = await freePort();
  writeFileSync(join(dir, "eula.txt"), "eula=true\n");
  writeFileSync(
    join(dir, "server.properties"),
    [
      "online-mode=false",
      "server-ip=127.0.0.1",
      `server-port=${port}`,
      "level-type=minecraft\\:flat",
      "generate-structures=false",
      "spawn-monsters=false",
      "view-distance=4",
      "simulation-distance=3",
      "",
    ].join("\n"),
  );
  writeFileSync(join(dir, "bukkit.yml"), "settings:\n  allow-end: false\n");
  // How long the server keeps a chunk that nothing needs (default 10 s).
  mkdirSync(join(dir, "config"));
  writeFileSync(
    join(dir, "config", "paper-world-defaults.yml"),
    "_version: 31\nchunks:\n  delay-chunk-unloads-by: 1s\n",
  );

  let server = new SandboxServer({ serverDir: dir, javaPath: t.javaPath });
  const boot = async (): Promise<void> => {
    server = new SandboxServer({ serverDir: dir, javaPath: t.javaPath });
    server.start();
    await server.waitForLine(/Done \([0-9.]+s\)!/, 90_000);
  };
  /** Run a console command and return its answer. */
  const ask = async (command: string, answer: RegExp): Promise<string> => {
    const mark = server.mark();
    server.sendCommand(command);
    return (await server.waitForLine(answer, 15_000, mark))[0];
  };
  /** Let game time pass here. t.passTicks and t.sleep do so on the other server. */
  const passTicks = (ticks: number): Promise<string> =>
    ask(`minecraft:tick sprint ${ticks}`, /Sprint completed with /);
  const count = async (selector: string): Promise<number> => {
    const answer = await ask(
      `execute if entity ${selector}`,
      /Test passed\W+count: \d+|Test failed/i,
    );
    return Number(/\d+/.exec(answer)?.[0] ?? 0);
  };
  const until = async (what: string, done: () => Promise<boolean>): Promise<void> => {
    const deadline = Date.now() + 30_000;
    while (!(await done())) {
      if (Date.now() >= deadline) throw new Error(`timed out waiting until ${what}`);
      await t.realSleep(100);
    }
  };
  /** Wait for this many, and see that it stays so while the engine looks a few times. */
  const settles = async (when: string, tag: string, want: number): Promise<void> => {
    await until(`${when}: ${want} of ${tag}`, async () => (await count(`@e[tag=${tag}]`)) === want);
    await passTicks(44);
    const got = await count(`@e[tag=${tag}]`);
    if (got !== want) throw new Error(`${when}: ${tag} must stay at ${want}, got ${got}`);
  };
  const loadChunk = async (on: boolean): Promise<void> => {
    server.sendCommand(`forceload ${on ? "add" : "remove"} ${at} ${at}`);
    await until(`the chunk is ${on ? "loaded" : "unloaded"}`, async () =>
      (await ask(`execute if loaded ${at} -60 ${at}`, /Test (passed|failed)/)).endsWith(
        on ? "passed" : "failed",
      ),
    );
  };
  /** Unload the chunk for a moment. */
  const blink = async (meanwhile?: () => Promise<unknown>): Promise<void> => {
    await loadChunk(false);
    await meanwhile?.();
    await loadChunk(true);
  };
  /** Unload the chunk for good, and load it again. */
  const loadAnew = async (): Promise<void> => {
    await loadChunk(false);
    await t.realSleep(3000);
    await loadChunk(true);
  };
  const reload = (): Promise<string> => ask("skript-ts reload", /Loaded \d+ script\(s\)/);
  /** How often a line of the log had this text since `mark`. */
  const logged = (text: string, mark: number): number =>
    server.logLines.slice(mark).filter((line) => line.includes(text)).length;
  /** Does actor(id) have a value? */
  const here = async (id: string): Promise<boolean> => {
    const mark = server.mark();
    await ask(`actorstate ${id}`, new RegExp(`state ${id}: asked`));
    return server.logLines.slice(mark).some((line) => line.includes(`state ${id}: here`));
  };
  /** A bot library for this server. */
  const context = (): BehaviorContext =>
    createBehaviorContext({
      host: "127.0.0.1",
      port,
      version: "1.21.11",
      console: (command) => server.sendCommand(command),
      logLines: () => server.logLines,
      mode: t.mode,
      serverDir: dir,
      javaPath: t.javaPath,
    });
  return {
    boot,
    context,
    ask,
    passTicks,
    count,
    until,
    settles,
    loadChunk,
    blink,
    loadAnew,
    reload,
    logged,
    mark: (): number => server.mark(),
    here,
    send: (command: string): void => server.sendCommand(command),
    stop: (): Promise<void> => server.stop(),
    /** End the server at once, as a crash does. */
    async crash(): Promise<void> {
      process.kill(server.pid as number, "SIGKILL");
      while (server.running) await t.realSleep(50);
    },
    installEngine,
    removeEngine: (): void => rmSync(join(dir, engineJar)),
    installProgram,
    removeProgram: (): void => rmSync(join(dir, program)),
    async close(): Promise<void> {
      if (server.running) await server.stop();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
