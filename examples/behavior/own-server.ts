import { copyFileSync, existsSync, mkdirSync, symlinkSync } from "node:fs";
import { createServer } from "node:net";
import { join } from "node:path";

// For the suites that restart or kill their server, and therefore boot
// one of their own next to the sandbox.

export const freePort = (): Promise<number> =>
  new Promise((resolve, reject) => {
    const probe = createServer();
    probe.on("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();
      const port = typeof address === "object" && address !== null ? address.port : 0;
      probe.close(() => resolve(port));
    });
  });

/** Plugins that let the bots join a server newer than their Minecraft version. */
const TRANSLATORS = ["ViaVersion.jar", "ViaBackwards.jar"];

/** Give the server in `dir` the sandbox's server software. */
export function shareServerSoftware(sandboxDir: string, dir: string): void {
  for (const name of ["paper.jar", "libraries", "cache", "versions"]) {
    const source = join(sandboxDir, name);
    if (existsSync(source)) symlinkSync(source, join(dir, name));
  }
  mkdirSync(join(dir, "plugins"), { recursive: true });
  for (const name of TRANSLATORS) {
    const source = join(sandboxDir, "plugins", name);
    if (existsSync(source)) copyFileSync(source, join(dir, "plugins", name));
  }
}
