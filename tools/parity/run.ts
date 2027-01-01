/**
 * Runs one generated program under the real Skript and under the engine,
 * and lists where they differ (docs/parity.md).
 *
 *   pnpm exec tsx tools/parity/run.ts [--only <kind,...>] [--java <path>]
 *       [--examples <n>] [--fresh] [--json <file>]
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { emit } from "../../src/emit.js";
import { readCatalog } from "./catalog.js";
import { compare, type Difference, readable, sort } from "./compare.js";
import { KNOWN } from "./known.js";
import { buildProgram } from "./program.js";
import { type Outcome, runMode } from "./runtime.js";

const rootDir = resolve(import.meta.dirname, "../..");
const { values: args } = parseArgs({
  options: {
    only: { type: "string" },
    java: { type: "string", default: process.env["SKRIPT_TS_JAVA"] ?? "java" },
    examples: { type: "string", default: "3" },
    fresh: { type: "boolean", default: false },
    json: { type: "string" },
  },
});
// Its world, scripts and variables are deleted at every start, so it is not for the user to choose.
const serverDir = join(rootDir, "server/parity");
const log = (line: string): void => console.error(line);

const catalog = readCatalog(rootDir);
const only = args.only?.split(",");
const unknown = only?.filter((name) => !catalog.some(({ kind }) => kind === name)) ?? [];
if (unknown.length > 0) throw new Error(`no such kind: ${unknown.join(", ")}`);
const program = buildProgram(
  catalog.filter(({ kind }) => only === undefined || only.includes(kind)),
);
const source = emit(program.script);

/** What the real Skript says about a program stays the same, so it is asked once. */
async function skriptOutcome(): Promise<Outcome> {
  const runtime = ["runtime.ts", "chat.ts", "../../.github/scripts/verify-sandbox.sh"].map((file) =>
    readFileSync(join(import.meta.dirname, file), "utf8"),
  );
  const hash = createHash("sha256")
    .update([source, ...runtime].join("\0"))
    .digest("hex");
  const cache = join(serverDir, `skript-results/${hash.slice(0, 16)}.json`);
  if (!args.fresh && existsSync(cache)) {
    log(`skript: using the results in ${cache} (--fresh asks again)`);
    return JSON.parse(readFileSync(cache, "utf8")) as Outcome;
  }
  const outcome = await runMode(
    { rootDir, serverDir, javaPath: args.java, log },
    "skript",
    program,
  );
  mkdirSync(join(serverDir, "skript-results"), { recursive: true });
  writeFileSync(cache, JSON.stringify(outcome));
  return outcome;
}

const skript = await skriptOutcome();
const engine = await runMode({ rootDir, serverDir, javaPath: args.java, log }, "engine", program);
const result = compare(program, source, { skript, engine }, KNOWN);

const examples = Number(args.examples);
function groupBy(items: readonly Difference[], key: (item: Difference) => string) {
  const groups = new Map<string, Difference[]>();
  for (const item of items) groups.set(key(item), [...(groups.get(key(item)) ?? []), item]);
  return [...groups].sort(([, a], [, b]) => b.length - a.length);
}

/** By node, and in it by what became of what: thousands of differences have few causes. */
function list(differences: readonly Difference[]): void {
  for (const [kind, ofKind] of groupBy(differences, ({ probe }) => probe.kind)) {
    console.log(`\n${kind}: ${ofKind.length}`);
    const { section } = (ofKind[0] as Difference).probe;
    const change = ({ skript: s, engine: e }: Difference): string =>
      `Skript: ${sort(s, section)}, engine: ${sort(e, section)}`;
    for (const [what, group] of groupBy(ofKind, change)) {
      console.log(`  ${group.length} x ${what}`);
      // Spread over the group: neighbours say the same.
      const step = Math.max(1, Math.floor(group.length / examples));
      for (const { probe, inputs, skript: s, engine: e } of group
        .filter((_, i) => i % step === 0)
        .slice(0, examples)) {
        const given = Object.entries(inputs).map(([field, value]) => `${field}=${value}`);
        const results = `${readable(s, section)}  <>  ${readable(e, section)}`;
        console.log(`    ${probe.name} [${probe.form}] ${given.join(", ")}: ${results}`);
      }
    }
  }
}

console.log(`${result.compared} results compared, of ${program.probes.length} probes.`);
console.log(`\n== New differences: ${result.differences.length}`);
list(result.differences);
console.log(`\n== Not the same twice in one runtime: ${result.unstable.length}`);
list(result.unstable);
if (result.stopped.length > 0) {
  console.log("\n== Given up, as the script kept ending there: nothing after it was compared");
  for (const line of result.stopped) console.log(line);
}
console.log("\n== Known differences");
for (const [{ doc, says, sometimes }, found] of result.known) {
  // With all kinds run, an entry that matches nothing has been fixed, or is
  // one that a server start may not show.
  const none = found.length === 0 && only === undefined;
  const gone = !none
    ? ""
    : sometimes === true
      ? " -- not this time; GONE if that is so in several runs"
      : " -- GONE, remove it from known.ts";
  console.log(`${found.length}\t${doc}: "${says}"${gone}`);
}
console.log(`\n== Not readable for Skript, so nothing to compare: ${result.unread.size} probes`);
for (const [name, [first]] of result.unread) {
  // A value written straight into a place of another type is refused by both type checkers.
  if (!name.endsWith(", direct")) console.log(`${name}: ${first}`);
}
if (program.refused.size > 0) {
  console.log("\n== Not written by the emitter, so nothing to compare");
  for (const [what, why] of program.refused) {
    // The types and the emitter refuse many a value written straight into another.
    if (!what.includes(", direct, ")) console.log(`${what}: ${why}`);
  }
}
console.log("\n== Not called");
for (const [kind, why] of program.skipped) console.log(`${kind}: ${why}`);
for (const [mode, { exceptions }] of Object.entries({ skript, engine })) {
  if (exceptions.length === 0) continue;
  console.log(`\n== Exceptions in the ${mode} log`);
  for (const line of exceptions) console.log(line);
}
if (args.json !== undefined) {
  writeFileSync(
    args.json,
    JSON.stringify(
      result.differences.map(({ probe, ...rest }) => ({
        name: probe.name,
        form: probe.form,
        ...rest,
      })),
      null,
      1,
    ),
  );
}
// The bot library leaves timers behind.
process.exit(result.differences.length === 0 ? 0 : 1);
