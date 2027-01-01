import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { root, setupHookFixture } from "./fixture.js";

const fx = setupHookFixture();

describe("local-pass.sh", () => {
  it("accepts only the owner's newest success, for the main under test", () => {
    const base = fx.git(fx.clone, "rev-parse", "HEAD");
    fx.git(fx.clone, "checkout", "-q", "-b", "topic");
    writeFileSync(join(fx.clone, "file"), "x");
    const head = fx.commit(fx.clone, "change");
    fx.git(fx.clone, "checkout", "-q", "main");
    fx.git(fx.clone, "merge", "-q", "--no-ff", "-m", "merge", "topic");
    fx.script(join(fx.temp, "bin/gh"), `exec jq -r "\${@: -1}" "${fx.temp}/statuses.json"`);
    const good = {
      context: "local/verify",
      state: "success",
      description: `base ${base} no suite affected`,
      creator: { login: "owner" },
    };
    const pass = (statuses: unknown[], sha = head): string => {
      writeFileSync(join(fx.temp, "statuses.json"), JSON.stringify(statuses));
      const file = join(root, ".github/scripts/local-pass.sh");
      const path = `${join(fx.temp, "bin")}:${process.env.PATH}`;
      const options = { cwd: fx.clone, env: { ...fx.env, PATH: path, REPO: "owner/repo" } };
      return execFileSync("bash", [file, "verify", sha], options).toString().trim();
    };
    expect(pass([good])).toBe("true");
    expect(pass([])).toBe("false");
    expect(pass([{ ...good, state: "failure" }, good])).toBe("false");
    expect(pass([{ ...good, creator: { login: "other" } }])).toBe("false");
    expect(pass([{ ...good, description: `base ${head} x` }])).toBe("false");
    expect(pass([{ ...good, description: null }])).toBe("false");
    expect(pass([good], base)).toBe("false");
    fx.git(fx.clone, "checkout", "-q", "--detach", head);
    expect(pass([good])).toBe("false");
  });
});
