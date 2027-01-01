import { spawn, type ChildProcess } from "node:child_process";
import type { Socket } from "node:net";
import { createInterface } from "node:readline";
import { stripAnsi } from "./ansi.js";

export interface SandboxServerOptions {
  /** Directory containing paper.jar and the server data files. */
  serverDir: string;
  /** Java executable to run. */
  javaPath: string;
  /** Server jar file name inside serverDir. Default "paper.jar". */
  jarName?: string;
  /**
   * Max heap passed as -Xmx. Default: the SKRIPT_TS_SERVER_HEAP
   * environment variable when set, otherwise "512m".
   */
  maxHeap?: string;
  /**
   * Extra JVM arguments appended after the defaults (for example to
   * raise a specific limit). Default: SKRIPT_TS_SERVER_JVM_ARGS,
   * split on whitespace, when set. Later occurrences of a size flag
   * win, but selecting another GC also needs -XX:-UseSerialGC, or
   * the JVM refuses to start with both collectors selected.
   */
  jvmArgs?: string[];
  /** Called for every output line (stdout and stderr merged). */
  onLine?: (line: string) => void;
}

/**
 * Default max heap for the sandbox server. The whole process (heap,
 * metaspace, code cache, direct buffers, thread stacks) has to stay
 * below 1 GiB — with several sandboxes running side by side on a
 * developer machine, the old -Xmx1G alone already reached ~1.3 GiB
 * of footprint. Raise it with SKRIPT_TS_SERVER_HEAP (e.g. "1G") when
 * a suite genuinely needs more.
 */
export const DEFAULT_SERVER_HEAP = "512m";

/**
 * Young-generation cap derived from the heap (3/16 of it, so the
 * 512m default lands on 96m): a fixed 96m would silently stay
 * small when SKRIPT_TS_SERVER_HEAP raises the heap for a heavier
 * server. Unparseable sizes fall back to 96m (the JVM rejects
 * such a heap size at startup regardless).
 */
function maxNewSizeArg(heap: string): string {
  const m = /^(\d+(?:\.\d+)?)([kKmMgG]?)$/.exec(heap.trim());
  if (m === null) return "-XX:MaxNewSize=96m";
  const value = Number(m[1]);
  const suffix = (m[2] ?? "").toLowerCase();
  const mb =
    suffix === "g"
      ? value * 1024
      : suffix === "m"
        ? value
        : suffix === "k"
          ? value / 1024
          : value / (1024 * 1024);
  return `-XX:MaxNewSize=${Math.max(32, Math.round((mb * 3) / 16))}m`;
}

/**
 * JVM arguments for the sandbox server: every way the CLI boots a
 * server (verify, the probe host) goes through SandboxServer, so the
 * memory limits live here in one place. SerialGC (single-threaded,
 * no GC thread stacks) plus explicit caps on the off-heap areas that
 * otherwise sit on top of -Xmx keep the footprint close to the heap.
 * Thread stacks stay at 1m (the Linux x64 JVM default) instead of
 * going lower, so recursive scripts get close to production headroom.
 * The code cache is sized generously (192m reserved; only touched
 * pages count) so the JVM does not flush it mid-run — a flush is a
 * Full GC pause long enough to disturb timing-sensitive suites.
 * MaxNewSize caps SerialGC's young generation (3/16 of the heap,
 * 96m at the default) so post-startup allocation-failure Full GCs
 * stay rarer.
 */
export function serverJvmArgs(opts: { maxHeap?: string; jvmArgs?: string[] } = {}): string[] {
  const heap =
    [opts.maxHeap, process.env["SKRIPT_TS_SERVER_HEAP"]].map((v) => v?.trim()).find((v) => v) ??
    DEFAULT_SERVER_HEAP;
  const extra =
    opts.jvmArgs ?? (process.env["SKRIPT_TS_SERVER_JVM_ARGS"] ?? "").split(/\s+/).filter(Boolean);
  // A trailing -Xmx in the extra args wins over the heap above, so
  // derive the young-generation cap from the effective heap.
  const extraHeap = [...extra]
    .reverse()
    .find((a) => a.startsWith("-Xmx"))
    ?.slice(4);
  return [
    `-Xms32m`,
    `-Xmx${heap}`,
    "-XX:+UseSerialGC",
    "-XX:MaxMetaspaceSize=192m",
    "-XX:ReservedCodeCacheSize=192m",
    "-XX:MaxDirectMemorySize=64m",
    maxNewSizeArg(extraHeap ?? heap),
    "-Xss1m",
    "-XX:TieredStopAtLevel=1",
    ...extra,
  ];
}

interface Waiter {
  re: RegExp;
  fromIndex: number;
  resolve: (match: RegExpMatchArray) => void;
  reject: (err: Error) => void;
  timer: NodeJS.Timeout;
}

/** Nothing is ever written to it, so `read` ends when the pipe closes. */
const STOP_AFTER_PARENT = `
read -r _
kill -TERM "$1" || exit 0
for _ in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15; do sleep 1; kill -0 "$1" || exit 0; done
kill -KILL "$1"`;

/**
 * Stop a server when this process ends, in whatever way: a server does
 * not mind that nobody is at its console any more, and would run on for
 * good. A small shell holds the other end of a pipe that closes with
 * this process, also on SIGKILL, where no code of ours runs. It is
 * detached, so that Ctrl-C does not end it first.
 *
 * Returns what ends the watch: once the server is gone, its PID may
 * become that of another process.
 */
function stopAfterParent(pid: number): () => void {
  if (process.platform === "win32") return () => {};
  const watch = spawn("/bin/sh", ["-c", STOP_AFTER_PARENT, "skript-ts-watch", `${pid}`], {
    cwd: "/",
    detached: true,
    stdio: ["pipe", "ignore", "ignore"],
  });
  watch.on("error", () => {}); // without a shell, as before
  watch.stdin.on("error", () => {});
  // Neither may keep this process alive.
  watch.unref();
  (watch.stdin as Socket).unref();
  return () => void watch.kill("SIGKILL");
}

/**
 * Controls the throwaway Paper sandbox server as a child process:
 * spawn with piped stdin/stdout, wait for log patterns, send console
 * commands, and stop gracefully (escalating to signals on timeout).
 */
export class SandboxServer {
  private proc: ChildProcess | null = null;
  private readonly lines: string[] = [];
  private waiters: Waiter[] = [];
  private exitInfo: { code: number | null; signal: string | null } | null = null;
  private closed = false;
  private exitWaiters: ((info: { code: number | null; signal: string | null }) => void)[] = [];

  constructor(private readonly opts: SandboxServerOptions) {}

  get running(): boolean {
    return this.proc !== null && this.exitInfo === null;
  }

  /** PID of the server child process, or null when it was never started. */
  get pid(): number | null {
    return this.proc?.pid ?? null;
  }

  /** Current number of buffered log lines; pass to waitForLine as fromIndex to only see future lines. */
  mark(): number {
    return this.lines.length;
  }

  get logLines(): readonly string[] {
    return this.lines;
  }

  /** Last lines of the server log, for failure diagnostics. */
  tail(count: number): string {
    return this.lines.slice(-count).join("\n");
  }

  /**
   * Error for a start or wait that failed because the server went
   * away, with the last output lines attached: a JVM that refuses
   * its flags (an invalid -Xmx, conflicting GC selection) prints
   * the reason as its final lines and exits with code 1, which is
   * otherwise reported as a bare exit code.
   */
  private exitedError(message: string): Error {
    const tail = this.tail(20);
    return new Error(tail === "" ? message : `${message}\n--- last server output ---\n${tail}`);
  }

  start(): void {
    if (this.proc !== null) throw new Error("server already started");
    const jar = this.opts.jarName ?? "paper.jar";
    const proc = spawn(this.opts.javaPath, [...serverJvmArgs(this.opts), "-jar", jar, "nogui"], {
      cwd: this.opts.serverDir,
      stdio: ["pipe", "pipe", "pipe"],
    });
    this.proc = proc;
    for (const stream of [proc.stdout, proc.stderr]) {
      if (stream === null) continue;
      createInterface({ input: stream }).on("line", (line) => {
        if (line !== "") this.pushLine(line);
      });
    }
    const unwatch = proc.pid === undefined ? () => {} : stopAfterParent(proc.pid);
    proc.on("exit", (code, signal) => {
      unwatch();
      this.exitInfo = { code, signal };
      const waiters = this.exitWaiters;
      this.exitWaiters = [];
      for (const w of waiters) w(this.exitInfo);
    });
    // Reject waiters on close, not exit: exit can fire while the
    // stdio streams are still flushing, which would drop the final
    // output lines (often the JVM's own reason for dying) from the
    // tail attached to the error.
    proc.on("close", (code, signal) => {
      this.closed = true;
      for (const w of this.waiters.splice(0)) {
        clearTimeout(w.timer);
        w.reject(
          this.exitedError(
            `server exited (code=${code}, signal=${signal}) while waiting for ${w.re}`,
          ),
        );
      }
    });
    proc.on("error", (err) => {
      // A process that could not be started never reports an exit.
      if (proc.pid === undefined) this.exitInfo = { code: null, signal: null };
      for (const w of this.waiters.splice(0)) {
        clearTimeout(w.timer);
        w.reject(this.exitedError(err.message));
      }
    });
  }

  private pushLine(line: string): void {
    // The server console colorizes its output when the surrounding
    // terminal advertises color (e.g. the CLI running in a tmux
    // pane), embedding ANSI escapes inside the logged phrases.
    // Everything downstream — waitForLine patterns, the Skript log
    // parser fed through onLine, the buffered log itself — judges
    // plain text, so strip the escapes once, here at ingestion.
    const clean = stripAnsi(line);
    this.lines.push(clean);
    this.opts.onLine?.(clean);
    const idx = this.lines.length - 1;
    this.waiters = this.waiters.filter((w) => {
      if (idx < w.fromIndex) return true;
      const m = w.re.exec(clean);
      if (m === null) return true;
      clearTimeout(w.timer);
      w.resolve(m);
      return false;
    });
  }

  /** Resolve with the first match at or after fromIndex, scanning buffered lines first. */
  waitForLine(re: RegExp, timeoutMs: number, fromIndex = 0): Promise<RegExpMatchArray> {
    for (let i = fromIndex; i < this.lines.length; i++) {
      const m = re.exec(this.lines[i] as string);
      if (m !== null) return Promise.resolve(m);
    }
    if (this.exitInfo !== null) {
      return Promise.reject(
        this.exitedError(
          `server already exited (code=${this.exitInfo.code}) while waiting for ${re}`,
        ),
      );
    }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiters = this.waiters.filter((w) => w.timer !== timer);
        reject(new Error(`timed out after ${timeoutMs}ms waiting for ${re}`));
      }, timeoutMs);
      timer.unref();
      this.waiters.push({ re, fromIndex, resolve, reject, timer });
    });
  }

  /** Send a console command to the server's stdin. */
  sendCommand(command: string): void {
    if (!this.running || this.proc?.stdin == null) {
      throw new Error("server is not running");
    }
    this.proc.stdin.write(command + "\n");
  }

  private waitExit(timeoutMs: number): Promise<boolean> {
    if (this.exitInfo !== null) return Promise.resolve(true);
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve(false), timeoutMs);
      timer.unref();
      this.exitWaiters.push(() => {
        clearTimeout(timer);
        resolve(true);
      });
    });
  }

  /**
   * Stop the server: console `stop` first, then SIGTERM, then SIGKILL.
   * Throws after a SIGKILL: the server had no chance to save.
   */
  async stop(timeoutMs = 120_000, termMs = 15_000): Promise<void> {
    const killed = await this.end(timeoutMs, termMs);
    // The last output can come after the exit (see start); callers judge
    // the log. A process that outlives the server may hold it open.
    for (let i = 0; i < 40 && this.proc !== null && !this.closed; i++) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    if (killed) throw this.exitedError("the server did not stop and was killed");
  }

  /** Whether it took a SIGKILL. */
  private async end(timeoutMs: number, termMs: number): Promise<boolean> {
    if (this.proc === null || this.exitInfo !== null) return false;
    try {
      this.sendCommand("stop");
    } catch {
      // stdin already closed; fall through to signals.
    }
    if (await this.waitExit(timeoutMs)) return false;
    this.proc.kill("SIGTERM");
    if (await this.waitExit(termMs)) return false;
    this.proc.kill("SIGKILL");
    await this.waitExit(10_000);
    return true;
  }
}
