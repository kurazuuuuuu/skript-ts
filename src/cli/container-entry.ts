/**
 * The process inside the container of `verify --container`; the other
 * end is container.ts. Runs from the read-only mount of the project with
 * the image's plain node, hence no imports from other project files.
 *
 *   node container-entry.ts <project root on the host> <verify arguments...>
 *
 * The project is copied to the path it has on the host, so that paths in
 * the output are the ones the caller knows, and gets a server/ of its
 * own. Nothing is written to the host except the server's logs.
 */
import { spawn } from "node:child_process";
import {
  chownSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  symlinkSync,
} from "node:fs";
import { basename, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const PROJECT_MOUNT = "/host/project";
const REPORTS_MOUNT = "/host/reports";
const SERVER_VOLUME = "/host/server-files";
const IMAGE_NODE_MODULES = "/opt/skript-ts-deps/node_modules";

/** Files `verify` updates in the project; the copy's changes are lost with it. */
const REGISTRIES = ["resourcepack-registry.json", "fontchar-registry.json"];

/** Relative to the project: servers, build output and the logs of runs. */
const HOST_DIRS = ["server", "build", ".verify-container", join("engine", "build", "classes")];

/** False for what is built or installed on the host, private to it, or not needed. */
export function wanted(path: string): boolean {
  const rel = relative(PROJECT_MOUNT, path);
  if (HOST_DIRS.includes(rel)) return false;
  const name = basename(path);
  return name !== "node_modules" && name !== ".git" && name !== ".env" && !name.startsWith(".env.");
}

/**
 * Give the reports to whoever owns their directory. Never throws: the
 * run is over, and its result counts whatever became of the logs.
 */
export function handOverReports(dir: string): void {
  try {
    const owner = statSync(dir);
    for (const entry of readdirSync(dir, { recursive: true, encoding: "utf8" })) {
      try {
        chownSync(join(dir, entry), owner.uid, owner.gid);
      } catch {
        // A log the server just rotated away.
      }
    }
  } catch (err) {
    console.error(`Could not hand over the server logs: ${(err as Error).message}`);
  }
}

function leave(code: number): never {
  handOverReports(REPORTS_MOUNT);
  process.exit(code);
}

function run(command: string, args: string[], cwd: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, stdio: ["ignore", "inherit", "inherit"] });
    child.on("error", reject);
    child.on("exit", (code) => resolve(code ?? 1));
  });
}

function readRegistries(root: string): string {
  return REGISTRIES.map((file) => {
    const path = join(root, file);
    return existsSync(path) ? readFileSync(path, "utf8") : "";
  }).join("\0");
}

/** How often the kernel killed a process of this container for lack of memory. */
function memoryKills(): number {
  try {
    const events = readFileSync("/sys/fs/cgroup/memory.events", "utf8");
    return Number(/^oom_kill (\d+)$/m.exec(events)?.[1] ?? 0);
  } catch {
    return 0; // cgroup v1
  }
}

async function main(): Promise<void> {
  const [root, ...verifyArgs] = process.argv.slice(2) as [string, ...string[]];

  // The CLI on the host holds the other end of stdin. However it ends,
  // even by SIGKILL, this reaches EOF, and with this process the whole
  // container goes away.
  process.stdin.on("end", () => leave(130)).on("error", () => leave(130));
  process.stdin.resume();

  cpSync(PROJECT_MOUNT, root, { recursive: true, filter: wanted, verbatimSymlinks: true });
  symlinkSync(IMAGE_NODE_MODULES, join(root, "node_modules"));

  const prepared = await run(
    "bash",
    [
      join(root, "docker/verify/prepare-server.sh"),
      SERVER_VOLUME,
      join(root, ".github/scripts/verify-sandbox.sh"),
    ],
    root,
  );
  if (prepared !== 0) {
    console.error("Could not prepare the server files (see above)");
    leave(2);
  }

  // Paper only reads what it unpacked and the jar, so these stay in the
  // volume; everything else is this run's own.
  const files = join(SERVER_VOLUME, "server");
  const shared = ["cache", "libraries", "versions", "paper.jar"];
  const server = join(root, "server");
  cpSync(files, server, {
    recursive: true,
    filter: (path) => !shared.includes(relative(files, path)),
  });
  for (const name of shared) symlinkSync(join(files, name), join(server, name));
  // Straight to the host, so that they are there whatever happens here.
  for (const name of ["logs", "crash-reports"]) {
    mkdirSync(join(REPORTS_MOUNT, name));
    symlinkSync(join(REPORTS_MOUNT, name), join(server, name));
  }

  const registries = readRegistries(root);
  const code = await run("node", ["bin/skript-ts.mjs", "verify", ...verifyArgs], root);

  if (readRegistries(root) !== registries) {
    console.error(
      `This run gave out new ids in ${REGISTRIES.join(" or ")}, but only in the container. ` +
        "Run `skript-ts build` to record them in the project.",
    );
  }
  if (memoryKills() > 0) {
    console.error(
      "The container ran out of memory and a process was killed. " +
        "Allow it more with SKRIPT_TS_CONTAINER_MEMORY (for example 4g).",
    );
  }
  leave(code);
}

// Not when a test imports this file.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : String(err));
    leave(2);
  });
}
