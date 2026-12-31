import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createBehaviorContext, defineBehavior } from "../../src/behavior.js";
import { SandboxServer } from "../../src/cli/server.js";

// Variables across a server restart, in both runtimes. The suite
// restarts the server, so it boots one of its own next to the
// sandbox: same jars, a temporary folder, a free port.
//
//   1. /varfill stores an entity, which cannot be saved, and values
//      that can
//   2. stop, boot again, /varread with nobody online
//   3. /varread with the stored player online
//
// Between the boots, /varsame compares the stored player, who has
// left by then, with a player looked up by name.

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
  const dir = mkdtempSync(join(tmpdir(), "skript-ts-restart-"));
  const [jar, folder, program] =
    t.mode === "engine"
      ? ["skript-ts.jar", "skript-ts", "varrestart.ir.json"]
      : ["Skript.jar", "Skript", "varrestart.sk"];
  mkdirSync(join(dir, "plugins", folder, "scripts"), { recursive: true });
  for (const name of ["paper.jar", "libraries", "cache", "versions"]) {
    const source = join(t.serverDir, name);
    if (existsSync(source)) symlinkSync(source, join(dir, name));
  }
  for (const path of [jar, join(folder, "scripts", program)]) {
    copyFileSync(join(t.serverDir, "plugins", path), join(dir, "plugins", path));
  }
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
      "",
    ].join("\n"),
  );

  let server: SandboxServer | null = null;
  const boot = async (): Promise<SandboxServer> => {
    server = new SandboxServer({ serverDir: dir, javaPath: t.javaPath });
    server.start();
    await server.waitForLine(/Done \([0-9.]+s\)!/, 90_000);
    return server;
  };
  /** What /varread prints. */
  const read = async (running: SandboxServer): Promise<string[]> => {
    const mark = running.mark();
    running.sendCommand("varread");
    await running.waitForLine(/varread: done/, 15_000, mark);
    return running.logLines
      .slice(mark)
      .flatMap((line) => /varread: (.*)$/.exec(line)?.[1] ?? [])
      .slice(0, -1);
  };
  const expectLines = (when: string, actual: string[]): void => {
    const expected = [
      "block = 'air' at 0.5, 200.5, 0.5 in world 'world'",
      "boolean = true",
      "nan = NaN",
      "number = 1.5",
      "player = VarBot",
      "text = kept",
      "world = world",
      "the zombie is not set",
      "last = kept too",
      "VarBot in world",
    ];
    if (actual.join("\n") !== expected.join("\n")) {
      throw new Error(
        `${when}, /varread must print\n${expected.join("\n")}\nbut printed\n${actual.join("\n")}`,
      );
    }
  };

  try {
    let running = await boot();
    const own = createBehaviorContext({
      host: "127.0.0.1",
      port,
      version: "1.21.11",
      console: (command) => running.sendCommand(command),
      mode: t.mode,
      serverDir: dir,
      javaPath: t.javaPath,
    });
    let bot = await own.connect("VarBot");
    try {
      await own.console("op VarBot");
      const filled = bot.waitForMessage(/varfill: done/);
      bot.chat("/varfill");
      await filled;
    } finally {
      bot.disconnect();
    }
    await own.sleep(1000); // the engine saves on the next tick
    for (const [name, answer] of [
      ["VarBot", "yes"],
      ["VarStranger", "no"],
    ]) {
      const mark = running.mark();
      running.sendCommand(`varsame ${name}`);
      const [, said] = await running.waitForLine(/varsame: (yes|no)/, 15_000, mark);
      if (said !== answer) throw new Error(`/varsame ${name} must say ${answer}, not ${said}`);
    }
    await running.stop();
    // Engine: a value in a world that is not there is not set, but
    // stays in the file (Skript deletes it).
    const store = join(dir, "plugins", "skript-ts", "variables.json");
    const gone = { __world: true, name: "gone" };
    if (t.mode === "engine") {
      const saved = JSON.parse(readFileSync(store, "utf8")) as Record<string, unknown>;
      writeFileSync(
        store,
        JSON.stringify({ ...saved, "varrestart::gone": gone, "varrestartadded::1": gone }),
      );
    }

    running = await boot();
    expectLines("after the restart, with nobody online", await read(running));
    bot = await own.connect("VarBot");
    try {
      const greeted = bot.waitForMessage(/varread: hello/);
      expectLines("with the stored player back online", await read(running));
      await greeted;
      // Rewrites the store.
      const filled = bot.waitForMessage(/varfill: done/);
      bot.chat("/varfill");
      await filled;
    } finally {
      bot.disconnect();
    }
    await running.stop();
    if (t.mode === "engine") {
      const saved = JSON.parse(readFileSync(store, "utf8")) as Record<string, unknown>;
      for (const key of ["varrestart::gone", "varrestartadded::1"]) {
        if (JSON.stringify(saved[key]) !== JSON.stringify(gone)) {
          throw new Error(`${key}, whose world is not loaded, must stay in variables.json`);
        }
      }
      if (saved["varrestartadded::2"] !== "added") {
        throw new Error("listAdd must pass over an index that is kept in the file");
      }
    }
  } finally {
    const last = server as SandboxServer | null;
    if (last?.running) await last.stop();
    rmSync(dir, { recursive: true, force: true });
  }
});
