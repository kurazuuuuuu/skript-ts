/**
 * Resident probe host: a long-lived daemon that owns the Paper sandbox
 * server so later CLI invocations (`skript-ts probe run`) can iterate
 * probe scripts via `skript reload all` instead of rebooting.
 *
 *   probe-host --state-dir <dir> --server-dir <dir> --java <path>
 *
 * All communication with the CLI goes through the state directory:
 *   server.log          every server console line, appended
 *   host.pid/server.pid PID files for liveness checks
 *   ready               JSON { bootMs, serverPid }, written after boot
 *   stopped.json        written when the server has been stopped
 *   requests/<id>.json  { type: "command", command } | { type: "stop" }
 *   responses/<id>.json { ok: boolean, error?: string }
 *
 * The host is the only process that talks to the server's stdin, and it
 * always stops the server before exiting (console stop, then signals),
 * so a dead host never leaves a Java process holding the world lock.
 */
import {
  createWriteStream,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { SandboxServer } from "./server.js";

function parseArgs(argv: string[]): { stateDir: string; serverDir: string; javaPath: string } {
  const out = { stateDir: "", serverDir: "", javaPath: "" };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i] as string;
    const value = argv[++i];
    if (value === undefined) throw new Error(`missing value for ${arg}`);
    switch (arg) {
      case "--state-dir":
        out.stateDir = value;
        break;
      case "--server-dir":
        out.serverDir = value;
        break;
      case "--java":
        out.javaPath = value;
        break;
      default:
        throw new Error(`unknown option: ${arg}`);
    }
  }
  if (out.stateDir === "" || out.serverDir === "" || out.javaPath === "") {
    throw new Error("probe-host requires --state-dir, --server-dir and --java");
  }
  return out;
}

async function main(): Promise<void> {
  const { stateDir, serverDir, javaPath } = parseArgs(process.argv.slice(2));
  const requestsDir = join(stateDir, "requests");
  const responsesDir = join(stateDir, "responses");
  mkdirSync(requestsDir, { recursive: true });
  mkdirSync(responsesDir, { recursive: true });
  writeFileSync(join(stateDir, "host.pid"), `${process.pid}\n`, "utf8");

  const logStream = createWriteStream(join(stateDir, "server.log"), { flags: "a" });
  const server = new SandboxServer({
    serverDir,
    javaPath,
    onLine: (line) => {
      if (line !== "") logStream.write(line + "\n");
    },
  });

  let shuttingDown = false;
  const removePidFiles = (): void => {
    for (const name of ["host.pid", "server.pid"]) {
      const p = join(stateDir, name);
      if (existsSync(p)) rmSync(p);
    }
  };
  const writeStopped = (data: Record<string, unknown>): void => {
    try {
      writeFileSync(join(stateDir, "stopped.json"), JSON.stringify(data) + "\n", "utf8");
    } catch {
      // State dir may already be gone; nothing more to do.
    }
  };

  /** The server is gone afterwards, if need be killed; the host still has to clean up. */
  const stopServer = (timeoutMs: number): Promise<void> =>
    server
      .stop(timeoutMs)
      .catch((err: unknown) => console.error(err instanceof Error ? err.message : String(err)));

  const shutdown = async (via: "request" | "signal"): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    clearInterval(timer);
    await stopServer(60_000);
    writeStopped({ stopped: true, via });
    removePidFiles();
    logStream.end();
    process.exit(0);
  };
  process.on("SIGTERM", () => void shutdown("signal"));
  process.on("SIGINT", () => void shutdown("signal"));

  const startedAt = Date.now();
  server.start();
  const serverPid = server.pid;
  if (serverPid !== null) {
    writeFileSync(join(stateDir, "server.pid"), `${serverPid}\n`, "utf8");
  }

  let booted = false;
  void server.waitForLine(/Done \([0-9.]+s\)!/, 240_000).then(
    () => {
      booted = true;
      writeFileSync(
        join(stateDir, "ready"),
        JSON.stringify({ bootMs: Date.now() - startedAt, serverPid }) + "\n",
        "utf8",
      );
    },
    (err: unknown) => {
      // Boot failed or the server died during boot: stop whatever is
      // left, record the failure, and exit nonzero.
      void (async () => {
        if (shuttingDown) return;
        shuttingDown = true;
        clearInterval(timer);
        await stopServer(30_000);
        writeStopped({
          unexpected: true,
          reason: err instanceof Error ? err.message : String(err),
        });
        // The CLI shows the host log tail on failure; the reason
        // (with the server's last output lines attached) must reach
        // it, not only stopped.json.
        console.error(err instanceof Error ? err.message : String(err));
        removePidFiles();
        logStream.end();
        process.exit(1);
      })();
    },
  );

  const processed = new Set<string>();
  const writeResponse = (id: string, data: Record<string, unknown>): void => {
    writeFileSync(join(responsesDir, `${id}.json`), JSON.stringify(data) + "\n", "utf8");
  };
  const handleRequest = (id: string, raw: string): void => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      writeResponse(id, { ok: false, error: "unparseable request" });
      return;
    }
    const req = parsed as { type?: unknown; command?: unknown };
    if (req.type === "stop") {
      writeResponse(id, { ok: true });
      void shutdown("request");
      return;
    }
    if (req.type === "command" && typeof req.command === "string") {
      try {
        server.sendCommand(req.command);
        writeResponse(id, { ok: true });
      } catch (err) {
        writeResponse(id, { ok: false, error: err instanceof Error ? err.message : String(err) });
      }
      return;
    }
    writeResponse(id, { ok: false, error: "unknown request type" });
  };

  const timer = setInterval(() => {
    if (shuttingDown) return;
    // Unexpected server exit after boot: record it and leave; the
    // CLI's stop path verifies that no process survives before
    // removing the state. Before boot completes, a dead server is
    // left to the waitForLine rejection above, which reports the
    // failure (with the server's last output) and exits — racing it
    // here could exit between the process's exit and close events,
    // before that reason is printed.
    if (booted && !server.running) {
      shuttingDown = true;
      clearInterval(timer);
      writeStopped({ unexpected: true, reason: "server exited" });
      removePidFiles();
      logStream.end();
      process.exit(1);
    }
    let names: string[];
    try {
      names = readdirSync(requestsDir)
        .filter((f) => f.endsWith(".json"))
        .sort();
    } catch {
      return;
    }
    for (const name of names) {
      const id = name.slice(0, -".json".length);
      if (processed.has(id)) continue;
      processed.add(id);
      let raw: string;
      try {
        raw = readFileSync(join(requestsDir, name), "utf8");
      } catch {
        continue;
      }
      handleRequest(id, raw);
      if (shuttingDown) break;
    }
  }, 100);
  // Deliberately not unref'd: after the server dies, this timer may
  // be the only handle left, and an unref'd timer would let the
  // event loop empty and the host exit 0 before the monitor above
  // records the unexpected exit in stopped.json. Every exit path
  // here goes through process.exit, so keeping the loop alive is safe.
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(2);
});
