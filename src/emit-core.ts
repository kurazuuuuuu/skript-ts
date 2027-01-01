import type { Cond, EventFilter, Expr, SourceLoc, Stmt, TopLevel } from "./ast.js";

export function escapeText(s: string): string {
  return s.replace(/"/g, '""').replace(/%/g, "%%");
}

// ---------------------------------------------------------------------------
// Emitter tables: src/features/<name>/emit.ts holds one entry per node
// kind of the feature, and src/emit.ts installs them all here.
// ---------------------------------------------------------------------------

// Engine-builtin expressions (phases 6-10, 26, the
// world paint family, phase 28's cursor, the
// inventory free-space count, which the original has
// no expression for, and hidden item tags, which live
// in the PersistentDataContainer Skript cannot reach)
// exist only in the engine jar;
// there is no Skript text form to emit.
/** A node that exists only in the engine: a script using it has no .sk form. */
export type EngineOnly = "engine-only";

type EventNode = Extract<TopLevel, { kind: "event" }>;

interface AnyNodes {
  event: string;
  expr: { kind: string };
  cond: { kind: string };
  stmt: { kind: string };
  top: { kind: string };
}

type Of<Union, Kind> = Extract<Union, { kind: Kind }>;

interface Tables<N extends AnyNodes> {
  expr: { [K in N["expr"]["kind"]]: ((e: Of<N["expr"], K>) => string) | EngineOnly };
  /** "logic" marks and/or/not, which lower to control flow (see emitIfLines). */
  cond: {
    [K in N["cond"]["kind"]]:
      | ((c: Of<N["cond"], K>, negated: boolean) => string)
      | EngineOnly
      | "logic";
  };
  stmt: {
    [K in N["stmt"]["kind"]]:
      | ((s: Of<N["stmt"], K>, prefix: string, path: string, level: number) => OwnedLine[])
      | EngineOnly;
  };
  /** The header without filter-independent parts (priority, colon). */
  event: { [K in N["event"]]: ((f: EventFilter | undefined, t: EventNode) => string) | EngineOnly };
  top: {
    [K in N["top"]["kind"]]: ((t: Of<N["top"], K>, path: string) => OwnedLine[]) | EngineOnly;
  };
}

/** The emitters of one feature: an entry for every kind its Nodes declare. */
export type Emitters<N extends AnyNodes> = {
  readonly [S in keyof Tables<N> as [N[S]] extends [never] ? never : S]: Tables<N>[S];
};

interface Installed {
  expr: Map<string, ((e: Expr) => string) | EngineOnly>;
  cond: Map<string, ((c: Cond, negated: boolean) => string) | EngineOnly | "logic">;
  stmt: Map<
    string,
    ((s: Stmt, prefix: string, path: string, level: number) => OwnedLine[]) | EngineOnly
  >;
  event: Map<string, ((f: EventFilter | undefined, t: EventNode) => string) | EngineOnly>;
  top: Map<string, ((t: TopLevel, path: string) => OwnedLine[]) | EngineOnly>;
}

const installed: Installed = {
  expr: new Map(),
  cond: new Map(),
  stmt: new Map(),
  event: new Map(),
  top: new Map(),
};

/** Add the tables of the features. Two features claiming one kind is an error. */
export function installEmitters(features: readonly object[]): void {
  for (const feature of features) {
    for (const [section, table] of Object.entries(feature)) {
      const into = installed[section as keyof Installed] as Map<string, unknown>;
      for (const [kind, emitter] of Object.entries(table as object)) {
        if (into.has(kind)) throw new Error(`two features emit ${section} "${kind}"`);
        into.set(kind, emitter);
      }
    }
  }
}

/** The kinds of every condition. */
export function condKinds(): ReadonlySet<string> {
  return new Set(installed.cond.keys());
}

const engineOnly = (table: Map<string, unknown>): string[] =>
  [...table].filter(([, e]) => e === "engine-only").map(([kind]) => kind);

/** The node kinds that exist only in the engine. */
export function engineOnlyKinds(): ReadonlySet<string> {
  return new Set(
    [installed.expr, installed.cond, installed.stmt, installed.top].flatMap((t) => engineOnly(t)),
  );
}

/** The events that exist only in the engine. */
export function engineOnlyEvents(): ReadonlySet<string> {
  return new Set(engineOnly(installed.event));
}

export function emitValue(e: Expr): string {
  const emitter = installed.expr.get(e.kind);
  if (emitter === undefined) throw new Error("Unhandled Expr in emitValue");
  if (emitter === "engine-only") {
    throw new Error(
      `Unhandled Expr in emitValue: '${e.kind}' is an engine-only builtin with no .sk form`,
    );
  }
  return emitter(e);
}

/** An expression inside a string: `%<value>%`, except for the literals. */
export function emitString(e: Expr): string {
  switch (e.kind) {
    case "string":
      return escapeText(e.value);
    case "number":
      return String(e.value);
    case "boolean":
      return e.value ? "true" : "false";
    case "item":
      return e.name;
    case "format":
      return emitStringParts(e.parts);
    default:
      if (!installed.expr.has(e.kind)) throw new Error("Unhandled Expr in emitString");
      if (installed.expr.get(e.kind) === "engine-only") {
        throw new Error(
          `Unhandled Expr in emitString: '${e.kind}' is an engine-only builtin with no .sk form`,
        );
      }
      const emitted = emitValue(e);
      // Only the emitted shapes probed to break Skript's parsing
      // of the message on 2.17.1 are refused (see
      // hasUnembeddableEmitted): in a value position the same
      // expressions are fine, so this is a build error with the
      // workaround, not a silent mis-emit. Checked after
      // emitValue so an engine-only node's own refusal still
      // surfaces first.
      if (hasUnembeddableEmitted(emitted)) {
        throw new Error(
          'Unhandled Expr in emitString: this expression cannot be embedded in a message expression (its emitted form carries a "%" inside a string literal or a quoted string inside a variable index); assign it to a variable first and interpolate the variable',
        );
      }
      // Inside a string, a variable must be %-wrapped to interpolate
      // its value; a bare {..} would be literal text in Skript.
      return `%${emitted}%`;
  }
}

/**
 * Whether an emitted expression, placed inside a message's
 * %...% interpolation, is one Skript 2.17.1 fails to load
 * (all probed on the real server):
 *
 * - a "%" inside a string literal: `({r} otherwise "50%%")`
 *   and `({r} otherwise "guest %player%")` both fail to load,
 *   while a quoted literal without "%" there (`"plain"`,
 *   `"total::1"` from a nested fmt of literals) loads and
 *   reads back — the AST shape alone (a nested fmt, a "%" in
 *   some literal) is not what breaks it;
 * - a string literal inside a first-level variable index:
 *   `%{s::%"bread"%}%`, `%{s::%pf("bread")%}%` and
 *   `%{s::%"total::1"%}%` all fail to load in a message (the
 *   same forms load in a value position). A quoted index one
 *   level deeper — a variable used as the index of another
 *   variable — does load.
 *
 * Braces and "%" inside string literals do not count as
 * structure here, and a doubled `""` inside a literal is an
 * escaped quote, not its end.
 */
function hasUnembeddableEmitted(emitted: string): boolean {
  let braceDepth = 0;
  let inQuotes = false;
  for (let i = 0; i < emitted.length; i++) {
    const ch = emitted[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (emitted[i + 1] === '"') {
          i++;
          continue;
        }
        inQuotes = false;
      } else if (ch === "%") {
        return true;
      }
      continue;
    }
    if (ch === '"') {
      if (braceDepth === 1) return true;
      inQuotes = true;
    } else if (ch === "{") {
      braceDepth++;
    } else if (ch === "}") {
      braceDepth = Math.max(0, braceDepth - 1);
    }
  }
  return false;
}

export function emitStringParts(parts: readonly (string | Expr)[]): string {
  let result = "";
  for (const part of parts) {
    if (typeof part === "string") {
      result += escapeText(part);
    } else {
      result += emitString(part);
    }
  }
  return result;
}

/**
 * Emit a message expression: string literals and formats emit as
 * quoted Skript text; any other expression (a variable, a function
 * call, ...) emits as a bare value, which Skript's send/broadcast
 * effects accept (%objects%).
 */
export function emitText(t: Expr): string {
  switch (t.kind) {
    case "string":
      return `"${escapeText(t.value)}"`;
    case "format":
      return `"${emitStringParts(t.parts)}"`;
    default:
      return emitValue(t);
  }
}

/**
 * Emit a leaf condition (anything except and/or/not). With
 * `negated`, emit Skript's native negated form of the same leaf:
 * the compare condition's "is not ..." patterns, "is not op", and
 * "does not have permission" — all verified to parse and to behave
 * as exact boolean negations on the real Skript 2.17.1.
 */
export function emitLeafCond(c: Cond, negated: boolean): string {
  const emitter = installed.cond.get(c.kind);
  if (emitter === undefined) throw new Error("Unhandled Cond in emitCond");
  if (emitter === "engine-only") {
    throw new Error(
      `Unhandled Cond in emitCond: '${c.kind}' is an engine-only builtin with no .sk form`,
    );
  }
  if (emitter === "logic") {
    throw new Error(
      `Unhandled Cond in emitCond: '${c.kind}' is a logic node, not a leaf condition`,
    );
  }
  return emitter(c, negated);
}

/** One emitted line plus the AST node that produced it. */
export interface OwnedLine {
  text: string;
  node: string;
  loc?: SourceLoc;
}

export function own(text: string, node: string, loc: SourceLoc | undefined): OwnedLine {
  return loc === undefined ? { text, node } : { text, node, loc };
}

export function emitBlock(
  stmts: readonly Stmt[],
  level: number,
  parentPath: string,
  branch: string,
): OwnedLine[] {
  const lines: OwnedLine[] = [];
  stmts.forEach((stmt, i) => {
    lines.push(...emitStmt(stmt, level, `${parentPath}.${branch}[${i}]`));
  });
  return lines;
}

/**
 * Whether Skript's negated form holds exactly when the plain one does
 * not. Of a value that is missing or no text, "starts with" and "does
 * not start with" are both false (probed); two texts that are written
 * out are never missing.
 */
function hasExactNegation(c: Cond): boolean {
  const isText = (e: Expr): boolean => e.kind === "string" || e.kind === "format";
  if (c.kind === "startsWith") return isText(c.target) && isText(c.prefix);
  if (c.kind === "endsWith") return isText(c.target) && isText(c.suffix);
  return true;
}

/**
 * Emit an if statement, lowering logic conditions (and/or/not) to
 * control flow. The sandbox's Skript 2.17.1 rejects every textual
 * conjunction form probed (bare, parenthesized, =-forms, mixed
 * with permission conditions — all "Can't understand this
 * condition"), and has no general `not` condition either, so:
 *
 *   and(a, b)  ->  if a: if b: <then> else: <else>  / else: <else>
 *   or(a, b)   ->  if a: <then>  / else: if b: <then> else: <else>
 *   not(c)     ->  branches swapped when an else exists, De Morgan
 *                  for and/or, and Skript's native negated leaf
 *                  forms ("is not ...", "does not have ...") when
 *                  there is no else to swap into.
 *
 * The lowering is semantically exact: conditions in this subset
 * are pure, and the negated leaf forms are exact negations. Where
 * one is not (see hasExactNegation), the plain form is compared with
 * false instead.
 */
export function emitIfLines(
  cond: Cond,
  then: readonly Stmt[],
  elseOpt: readonly Stmt[] | undefined,
  level: number,
  path: string,
  loc: SourceLoc | undefined,
): OwnedLine[] {
  const prefix = " ".repeat(4 * level);
  switch (cond.kind) {
    case "and": {
      const inner: Stmt =
        elseOpt === undefined
          ? { kind: "if", cond: cond.right, then, loc }
          : { kind: "if", cond: cond.right, then, else: elseOpt, loc };
      return emitIfLines(cond.left, [inner], elseOpt, level, path, loc);
    }
    case "or": {
      const inner: Stmt =
        elseOpt === undefined
          ? { kind: "if", cond: cond.right, then, loc }
          : { kind: "if", cond: cond.right, then, else: elseOpt, loc };
      return emitIfLines(cond.left, then, [inner], level, path, loc);
    }
    case "not": {
      const inner = cond.cond;
      if (inner.kind === "not") {
        return emitIfLines(inner.cond, then, elseOpt, level, path, loc);
      }
      if (inner.kind === "and" || inner.kind === "or") {
        const flipped: Cond =
          inner.kind === "and"
            ? {
                kind: "or",
                left: { kind: "not", cond: inner.left },
                right: { kind: "not", cond: inner.right },
              }
            : {
                kind: "and",
                left: { kind: "not", cond: inner.left },
                right: { kind: "not", cond: inner.right },
              };
        return emitIfLines(flipped, then, elseOpt, level, path, loc);
      }
      if (elseOpt !== undefined) {
        return emitIfLines(inner, elseOpt, then, level, path, loc);
      }
      const negated = hasExactNegation(inner)
        ? emitLeafCond(inner, true)
        : `(whether ${emitLeafCond(inner, false)}) is false`;
      const lines = [own(`${prefix}if ${negated}:`, path, loc)];
      lines.push(...emitBlock(then, level + 1, path, "then"));
      return lines;
    }
    default: {
      const lines = [own(`${prefix}if ${emitLeafCond(cond, false)}:`, path, loc)];
      lines.push(...emitBlock(then, level + 1, path, "then"));
      if (elseOpt !== undefined) {
        lines.push(own(`${prefix}else:`, path, loc));
        lines.push(...emitBlock(elseOpt, level + 1, path, "else"));
      }
      return lines;
    }
  }
}

/**
 * Emit a while-loop head condition. A head cannot lower logic to
 * control flow the way emitIfLines does. Skript has no condition
 * for a conjunction either, but `whether <condition>` makes a
 * boolean, and a list of booleans can be compared with true (all
 * probed on 2.17.1, also that the list stops at the first operand
 * that decides, like the engine):
 *
 *   while ((whether {a} is 1) and (whether {b} is 2)) is true:
 *
 * A list compared with FALSE means something else ("or" is false
 * when any of them is), so a negation moves into the operands.
 */
export function emitWhileCond(c: Cond): string {
  let inner = c;
  let negated = false;
  for (; inner.kind === "not"; inner = inner.cond) negated = !negated;
  const negatedByHand = negated && (inner.kind === "chance" || !hasExactNegation(inner));
  return inner.kind === "and" || inner.kind === "or" || negatedByHand
    ? `${whileOperand(inner, negated)} is true`
    : emitLeafCond(inner, negated);
}

/** A condition of a while head as a boolean, or as a list of booleans that is to be compared with true. */
function whileOperand(c: Cond, negated: boolean): string {
  if (c.kind === "not") return whileOperand(c.cond, !negated);
  if (c.kind === "and" || c.kind === "or") {
    const word = (c.kind === "and") === negated ? "or" : "and";
    return `(${whileChain(c, word, negated).join(` ${word} `)})`;
  }
  // `chance` is the one leaf without a negated form, and some have one that is not exact.
  if (negated && (c.kind === "chance" || !hasExactNegation(c)))
    return `(whether (whether ${emitLeafCond(c, false)}) is false)`;
  return `(whether ${emitLeafCond(c, negated)})`;
}

/** The operands of a chain with one word; a chain with the other word in it is one operand. */
function whileChain(c: Cond, word: "and" | "or", negated: boolean): string[] {
  if (c.kind === "not") return whileChain(c.cond, word, !negated);
  if (c.kind !== "and" && c.kind !== "or") return [whileOperand(c, negated)];
  if (((c.kind === "and") === negated ? "or" : "and") !== word) {
    return [`(whether ${whileOperand(c, negated)} is true)`];
  }
  return [...whileChain(c.left, word, negated), ...whileChain(c.right, word, negated)];
}

export function invalidNameError(what: string, value: unknown, loc?: SourceLoc): Error {
  const location = loc ? ` (at ${loc.file}:${loc.line}:${loc.column})` : "";
  return new Error(`invalid ${what}: ${JSON.stringify(value)}${location}`);
}

export function emitStmt(s: Stmt, level: number, path: string): OwnedLine[] {
  const prefix = " ".repeat(4 * level);
  const emitter = installed.stmt.get(s.kind);
  if (emitter === undefined) throw new Error("Unhandled Stmt in emitStmt");
  if (emitter === "engine-only") {
    throw new Error(
      `Unhandled Stmt in emitStmt: '${s.kind}' is an engine-only builtin with no .sk form`,
    );
  }
  return emitter(s, prefix, path, level);
}

/**
 * A Skript type-name list as it appears in a filtered event
 * header: one name bare, two joined with "or", three or more as
 * "a, b or c" (all shapes verified to parse on Skript 2.17.1).
 */
export function typeList(names: readonly string[]): string {
  if (names.length === 1) return names[0]!;
  if (names.length === 2) return `${names[0]} or ${names[1]}`;
  return `${names.slice(0, -1).join(", ")} or ${names[names.length - 1]}`;
}

/**
 * An "and" list of already-emitted values, in the shape Skript
 * list positions take (lore lines, phase 17): one value bare,
 * two joined with "and", three or more as "a, b and c".
 */
export function andList(values: readonly string[]): string {
  if (values.length === 1) return values[0]!;
  if (values.length === 2) return `${values[0]} and ${values[1]}`;
  return `${values.slice(0, -1).join(", ")} and ${values[values.length - 1]}`;
}

/** The .sk header line of an event top-level, filter slots included (phase 16), plus the `with priority <level>` suffix when the handler declares one (cancellation / priority work, 2026-11-13 — the suffix comes after every filter slot, probed). */
function eventHeader(t: Extract<TopLevel, { kind: "event" }>): string {
  const base = eventHeaderBase(t);
  return t.priority === undefined ? `${base}:` : `${base} with priority ${t.priority}:`;
}

export function eventHeaderBase(t: EventNode): string {
  const emitter = installed.event.get(t.event);
  // Engine-only events (resourcePackStatus and the like) are
  // rejected by emitTop before the header is computed.
  if (emitter === undefined || emitter === "engine-only") {
    throw new Error(`Unhandled Event in eventHeader: '${t.event}'`);
  }
  return emitter(t.filter, t);
}

/** The filter slots that no Skript header has: a handler with one exists only in the engine. */
export const ENGINE_ONLY_FILTER_SLOTS: readonly (keyof EventFilter)[] = [
  "hand",
  "reasons",
  "causes",
];

export function emitTop(t: TopLevel, path: string): OwnedLine[] {
  if (t.kind === "event") {
    const slot = ENGINE_ONLY_FILTER_SLOTS.find((name) => t.filter?.[name] !== undefined);
    if (slot !== undefined) {
      throw new Error(
        `Unhandled Event in emitTop: the "${slot}" option of '${t.event}' is engine-only and has no .sk form`,
      );
    }
    if (installed.event.get(t.event) === "engine-only") {
      throw new Error(
        `Unhandled Event in emitTop: '${t.event}' is an engine-only builtin with no .sk form`,
      );
    }
    const header = eventHeader(t);
    return [own(header, path, t.loc), ...emitBlock(t.body, 1, path, "body")];
  }
  const emitter = installed.top.get(t.kind);
  if (emitter === undefined) throw new Error("Unhandled TopLevel in emitTop");
  if (emitter === "engine-only") {
    throw new Error(
      `Unhandled TopLevel in emitTop: '${t.kind}' is an engine-only builtin with no .sk form`,
    );
  }
  return emitter(t, path);
}
