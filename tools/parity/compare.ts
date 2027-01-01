/** Which results differ between the runtimes, and which of those are new. */
import { VOLATILE } from "./config.js";
import type { Probe, Program } from "./program.js";
import { cell, type Outcome } from "./runtime.js";

export interface Difference {
  probe: Probe;
  /** The values that went in, by field. */
  inputs: Readonly<Record<string, string>>;
  skript: string;
  engine: string;
}

export interface Known {
  /** Where the documents say so: a file, and the words to look for in it. */
  doc: string;
  says: string;
  /** Skript does not differ on every start, so that no match means nothing. */
  sometimes?: true;
  matches(difference: Difference): boolean;
}

export interface Comparison {
  compared: number;
  differences: Difference[];
  /** Results that changed between the two passes of one runtime. */
  unstable: Difference[];
  known: Map<Known, Difference[]>;
  /** Probes that ended the script too often, and where that was. */
  stopped: string[];
  /** What Skript could not read: these have nothing to compare with. */
  unread: Map<string, string[]>;
}

/** The probes and columns whose lines Skript rejected. */
function unreadCells(
  program: Program,
  source: string,
  errors: Outcome["errors"],
): { cells: Set<string>; lines: Map<string, string[]> } {
  const cells = new Set<string>();
  const byName = new Map<string, string[]>();
  const lines = source.split("\n");
  for (const { line, message } of errors) {
    let probe = -1;
    let column = 0;
    /** Only what the line is in counts, and not what comes before it. */
    let inside = Infinity;
    for (let i = line - 1; i >= 0; i--) {
      const text = lines[i] as string;
      const indent = text.search(/\S/);
      if (indent < 0 || indent >= inside) continue;
      inside = indent;
      if (column === 0 && probe < 0) {
        column = Number(/^ {20}if \{_column\} is (\d+):/.exec(text)?.[1] ?? 0);
      }
      if (probe < 0) probe = Number(/^ {8}if \{_probe\} is (\d+):/.exec(text)?.[1] ?? -1);
      const command = /^command \/(\S+)/.exec(text)?.[1];
      if (command === undefined) continue;
      probe = program.probes.findIndex((p) => p.command === command && p.number === probe);
      break;
    }
    const found = program.probes[probe];
    const text = (lines[line - 1] ?? "").trim();
    if (found === undefined) throw new Error(`Skript rejects the frame: ${text}: ${message}`);
    cells.add(`${probe}:${column === 0 ? "*" : column}`);
    const name = `${found.name}, ${found.form}`;
    byName.set(name, [...(byName.get(name) ?? []), `${text} -- ${message}`]);
  }
  return { cells, lines: byName };
}

/** Between the results of two passes that are not the same. */
const THEN = "\0";

/** For a result that is never the same: whether there is one, and its type. */
const typeOnly = (result: string): string => result.split("|")[0] as string;

/**
 * Skript has no `type of` for a number or a text, but the engine has.
 * That is one difference, of typeOf, and not one of every expression.
 */
function untyped(skript: string, engine: string): string {
  const [type] = skript.split("|");
  return type === "=<none>" ? engine.replace(/^=[^|]*/, "=<none>") : engine;
}

export function compare(
  program: Program,
  source: string,
  outcomes: { skript: Outcome; engine: Outcome },
  knownDifferences: readonly Known[],
): Comparison {
  const { skript, engine } = outcomes;
  const unread = unreadCells(program, source, skript.errors);
  const comparison: Comparison = {
    compared: 0,
    differences: [],
    unstable: [],
    known: new Map(knownDifferences.map((known) => [known, []])),
    stopped: [],
    unread: unread.lines,
  };
  program.probes.forEach((probe, index) => {
    if (unread.cells.has(`${index}:*`)) return;
    const volatile = VOLATILE[probe.kind];
    /** The first cell that some run did not come to. */
    let end: readonly [number, number] = [Infinity, 0];
    for (const [mode, { passes }] of Object.entries(outcomes)) {
      for (const results of passes) {
        const at = results[`${index}:stopped`]?.split(":").map(Number) as
          | [number, number]
          | undefined;
        if (at === undefined) continue;
        if (at[0] < end[0] || (at[0] === end[0] && at[1] < end[1])) end = at;
        const place = `row ${at[0]} of ${probe.rows.length}, column ${at[1]} of ${probe.columns.length}`;
        const line = `${probe.name}, ${probe.form}: ${mode}, ${place}`;
        if (!comparison.stopped.includes(line)) comparison.stopped.push(line);
      }
    }
    probe.rows.forEach((row, r) => {
      probe.columns.forEach((column, c) => {
        if (unread.cells.has(`${index}:${c + 1}`)) return;
        if (r + 1 > end[0] || (r + 1 === end[0] && c + 1 >= end[1])) return;
        if (volatile?.values?.includes(column) === true) return;
        const key = cell(index, r + 1, c + 1);
        const read = (results: Readonly<Record<string, string>>): string => {
          const result = results[key] ?? "-";
          return volatile === undefined ? result : typeOnly(result);
        };
        comparison.compared++;
        const [s1, s2] = skript.passes.map(read) as [string, string];
        const [e1, e2] = engine.passes.map(read) as [string, string];
        const inputs: Record<string, string> = {};
        if (probe.fields.row !== undefined) inputs[probe.fields.row] = row;
        if (probe.fields.column !== undefined) inputs[probe.fields.column] = column;
        const difference = { probe, inputs, skript: s1, engine: untyped(s1, e1) };
        const unstable = s1 !== s2 || e1 !== e2;
        if (!unstable && s1 === difference.engine) return;
        const known = knownDifferences.find((entry) => entry.matches(difference));
        if (known !== undefined) comparison.known.get(known)?.push(difference);
        else if (!unstable) comparison.differences.push(difference);
        else {
          comparison.unstable.push({
            ...difference,
            skript: s1 === s2 ? s1 : s1 + THEN + s2,
            engine: e1 === e2 ? e1 : e1 + THEN + e2,
          });
        }
      });
    });
  });
  return comparison;
}

const VERDICTS: Readonly<Record<string, string>> = {
  "": "neither it nor its negation holds",
  T: "true",
  TN: "both it and its negation hold",
};

/** A result the way a person reads it. */
export function readable(result: string, section: Probe["section"]): string {
  if (result.includes(THEN)) {
    return result
      .split(THEN)
      .map((one) => readable(one, section))
      .join(", then ");
  }
  if (result === "!") return "ENDS THE SCRIPT";
  if (result === "-") return section === "cond" ? "false" : "no value";
  const [head = "", exact = "", ...rest] = result.split("|");
  const text = rest.join("|");
  if (head === "?") return VERDICTS[text] ?? text;
  const shown = JSON.stringify(text);
  if (head.startsWith("*")) return `${head.slice(1)} values: ${shown}`;
  const precise = exact === "" || exact === "<none>" ? "" : ` (times 1000000: ${exact})`;
  return `${head === "=<none>" ? "" : `${head.slice(1)} `}${shown}${precise}`;
}

/** What sort of result it is, to put differences together that look alike. */
export function sort(result: string, section: Probe["section"]): string {
  const read = readable(result, section);
  return section === "cond" || !read.includes('"') ? read : "a value";
}
