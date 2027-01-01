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
import { defineBehavior } from "../../src/behavior.js";
import { SandboxServer } from "../../src/cli/server.js";
import { makeWorldVersion, readWorldState, requestWorld, worldUp } from "../../src/cli/world.js";
import { cuboid, defineWorld, item, location, mixFill } from "../../src/index.js";
import { WorldCanvas } from "../../src/world/canvas.js";
import type { MigrationFile } from "../../src/world/migration.js";
import { openWorld, sameBlock } from "./anvil.js";

// samples: worldmap

// World migrations and a killed server (engine-only). The suite needs
// a server it may kill, so it boots one of its own next to the
// sandbox: same jars, a temporary folder, a free port.
//
//   1. start a slow migration, save the half-done world, SIGKILL
//   2. the world on disk is half done, and still says Ver.0
//   3. boot again, run the same command: it completes
//   4. SIGKILL right after "done": every block is already on disk

const definition = defineWorld({
  draw(canvas) {
    canvas.paint(
      cuboid(location(0, 0, 0), location(159, 31, 159)),
      mixFill(
        [
          [item("stone"), 2],
          [item("oak_stairs[facing=west,half=top]"), 1],
        ],
        5,
      ),
    );
  },
});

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

export default defineBehavior(async (t) => {
  if (t.mode !== "engine") return; // engine-only features; see header comment
  const dir = mkdtempSync(join(tmpdir(), "skript-ts-crash-"));
  const serverDir = join(dir, "server");
  mkdirSync(join(serverDir, "plugins"), { recursive: true });
  for (const name of ["paper.jar", "libraries", "cache", "versions"]) {
    const source = join(t.serverDir, name);
    if (existsSync(source)) symlinkSync(source, join(serverDir, name));
  }
  copyFileSync(
    join(t.serverDir, "plugins", "skript-ts.jar"),
    join(serverDir, "plugins", "skript-ts.jar"),
  );
  writeFileSync(join(serverDir, "eula.txt"), "eula=true\n");
  // Same low-memory server settings as the sandbox (see
  // .github/scripts/verify-sandbox.sh): this second server runs
  // next to it, so it should not be the one that blows the budget.
  writeFileSync(
    join(serverDir, "server.properties"),
    [
      "online-mode=false",
      "server-ip=127.0.0.1",
      `server-port=${await freePort()}`,
      "level-type=minecraft\\:flat",
      "generate-structures=false",
      "view-distance=4",
      "simulation-distance=3",
      "",
    ].join("\n"),
  );
  writeFileSync(join(serverDir, "bukkit.yml"), "settings:\n  allow-end: false\n");
  mkdirSync(join(serverDir, "config"), { recursive: true });
  writeFileSync(
    join(serverDir, "config", "paper-global.yml"),
    [
      "_version: 31",
      "chunk-system:",
      "  io-threads: 1",
      "  worker-threads: 1",
      "misc:",
      "  enable-nether: false",
      "spark:",
      "  enabled: false",
      "",
    ].join("\n"),
  );

  let server: SandboxServer | null = null;
  const boot = async (): Promise<SandboxServer> => {
    server = new SandboxServer({ serverDir, javaPath: t.javaPath });
    server.start();
    await server.waitForLine(/Done \([0-9.]+s\)!/, 60_000);
    return server;
  };
  const kill = async (running: SandboxServer): Promise<void> => {
    process.kill(running.pid as number, "SIGKILL");
    while (running.running) await t.realSleep(50);
  };
  const canvas = new WorldCanvas(definition);
  await definition.draw(canvas);
  /** How many cells on disk are not the finished form. */
  const missing = (): number => {
    const saved = openWorld(join(serverDir, "world"));
    let n = 0;
    canvas.forEach((x, y, z, block) => {
      if (!sameBlock(saved(x, y, z), block)) n++;
    });
    return n;
  };

  try {
    const migrations = join(dir, "migrations");
    const migration = (await makeWorldVersion(definition, migrations, "基準")) as MigrationFile;

    let running = await boot();
    let halfway = (): void => {};
    const half = new Promise<void>((resolve) => (halfway = resolve));
    const interrupted = requestWorld(
      serverDir,
      { action: "apply", world: "world", direction: "up", budgetMs: 1 },
      {
        patch: migration.path,
        onStatus: ({ done = 0, total = 1 }) => {
          if (done / total > 0.2) halfway();
        },
      },
    );
    // Its CLI waits for a server that is gone; the outcome does not matter here.
    interrupted.catch(() => {});
    await Promise.race([half, interrupted]);
    const mark = running.mark();
    running.sendCommand("save-all flush");
    await running.waitForLine(/Saved the game/, 30_000, mark);
    await kill(running);

    const before = missing();
    if (before === 0 || before === migration.changed) {
      throw new Error(`the kill must leave a half-done world, ${before} cells are missing`);
    }

    running = await boot();
    const state = await readWorldState(serverDir, "world");
    if (state.version !== 0 || state.pending?.version !== 1) {
      throw new Error(`an unfinished migration must not count: ${JSON.stringify(state)}`);
    }
    await worldUp({ serverDir, world: "world", history: [migration] });
    await kill(running);
    const after = missing();
    if (after !== 0) throw new Error(`${after} cells were not on disk when "done" was reported`);
  } finally {
    const last = server as SandboxServer | null;
    if (last?.running) await kill(last);
    rmSync(dir, { recursive: true, force: true });
  }
});
