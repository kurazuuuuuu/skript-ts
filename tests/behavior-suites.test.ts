import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

// The suites share one server. A bot that a finished suite leaves behind
// keeps getting hit by mobs, and what the samples say about it ends up in
// the messages that later suites check.
const dir = resolve("examples/behavior");

describe("behavior suites", () => {
  const suites = readdirSync(dir).filter((name) => name.endsWith(".behavior.ts"));

  it.each(suites)("%s disconnects its bots, also when it fails", (name) => {
    const text = readFileSync(join(dir, name), "utf8");
    const count = (pattern: RegExp, within: string): number => within.match(pattern)?.length ?? 0;
    // The formatter lines up a block's closing brace with the line that opens it.
    const cleanup = [...text.matchAll(/^( *)\} finally \{\n([\s\S]*?)^\1\}/gm)].map((m) => m[2]);
    expect(
      count(/\.disconnect\(\)/g, cleanup.join("")),
      "disconnect every bot in a finally block",
    ).toBeGreaterThanOrEqual(count(/\bt\.connect\(/g, text));
  });
});
