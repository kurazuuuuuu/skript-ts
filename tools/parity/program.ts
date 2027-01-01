/**
 * Turns the catalog and the values into one script. Every expression and
 * condition becomes a few probes, and a probe goes through its values in
 * loops inside the script: the script stays small, and both runtimes run
 * the very same program.
 */
import type { Cond, Expr, Script, Stmt, TopLevel } from "../../src/ast.js";
import {
  add,
  argument,
  call,
  cmdArg,
  command,
  defineFunction,
  deleteVar,
  droppedItemEntity,
  equals,
  fmt,
  ifElse,
  isSet,
  lessThan,
  listAdd,
  listSize,
  localList,
  localVar,
  location,
  memoryVar,
  not,
  onDrop,
  param,
  player,
  returnValue,
  script,
  send,
  set,
  str,
  teleport,
  times,
  typeOf,
  whileLoop,
} from "../../src/api.js";
import { engineOnlyKinds } from "../../src/emit.js";
import { emitLeafCond, emitValue } from "../../src/emit-core.js";
import type { Kind, Slot } from "./catalog.js";
import {
  ARGUMENTS,
  DROPPED_ITEM,
  FIXED,
  LISTS,
  LITERALS,
  NOT_CALLED,
  OMITTED,
  PLURAL,
  SAMPLES,
  type Sample,
} from "./config.js";

export interface Probe {
  command: string;
  number: number;
  /** The node as it is called, such as `slotItem(inventory, slot)`. */
  name: string;
  kind: string;
  section: Kind["section"];
  /**
   * How the values get in: from a variable, from a list variable,
   * written straight into the expression, or from a variable with the
   * whole expression inside a text.
   */
  form: "variable" | "list" | "direct" | "text";
  rows: readonly string[];
  columns: readonly string[];
  /** The fields that rows and columns vary. */
  fields: { row?: string; column?: string };
}

export interface Program {
  script: Script;
  probes: readonly Probe[];
  /** Kinds without a probe, and why. */
  skipped: ReadonlyMap<string, string>;
  /** Forms the emitter refuses to write, and why. */
  refused: ReadonlyMap<string, string>;
}

const VALUE_NAMES = SAMPLES.map((sample) => sample.name);
const LIST_NAMES = LISTS.map((names) => `(${names.join(", ")})`);
const DIRECT = SAMPLES.filter(
  (sample): sample is Sample & { value: Expr } =>
    sample.value !== null && sample.onlyInVariable === undefined,
);

const row = localVar("row");
const column = localVar("column");
const all = localVar("all");

const slotVar = (index: number): Expr => localVar(`slot${index}`);
const slotList = (index: number): Expr => localList(`slot${index}`);

/** Every way to fill the fields that are not expressions. */
function literalChoices(kind: Kind): { label: string; fields: Record<string, unknown> }[] {
  let choices: { label: string; fields: Record<string, unknown> }[] = [{ label: "", fields: {} }];
  for (const slot of kind.slots) {
    if (slot.type === "expr" || slot.type === "exprs") continue;
    const values = slot.literals ?? LITERALS[`${kind.kind}.${slot.name}`];
    if (values === undefined) {
      if (slot.optional) continue;
      throw new Error(
        `${kind.kind}.${slot.name} takes a ${slot.type}: list some in LITERALS, ` +
          "or give the reason not to call it in NOT_CALLED (tools/parity/config.ts)",
      );
    }
    const options = [...(slot.optional ? [undefined] : []), ...values];
    choices = choices.flatMap(({ label, fields }) =>
      options.map((value) => ({
        label: value === undefined ? label : `${label} ${JSON.stringify(value)}`,
        fields: value === undefined ? fields : { ...fields, [slot.name]: value },
      })),
    );
  }
  return choices;
}

/** A way to call a node: its varying expression fields, and how to build it from them. */
interface Shape {
  name: string;
  fields: readonly string[];
  build(args: readonly Expr[]): Expr | Cond;
}

function shapes(kind: Kind): Shape[] {
  const out: Shape[] = [];
  for (const { label, fields } of literalChoices(kind)) {
    const slots = kind.slots.filter((slot) => slot.type === "expr" || slot.type === "exprs");
    const optional = slots.filter((slot) => slot.optional);
    const required = slots.filter((slot) => !slot.optional);
    // Without the optional fields, and with all of them.
    for (const used of optional.length === 0 ? [required] : [required, slots]) {
      for (const parts of argumentLists(kind, used, fields)) {
        const varying = parts.filter((part) => FIXED[`${kind.kind}.${part}`] === undefined);
        if (varying.length > 2) {
          throw new Error(`${kind.kind} varies ${varying.join(", ")}: keep some in FIXED`);
        }
        out.push({
          name: `${kind.kind}(${parts.join(", ")})${label}`,
          fields: varying,
          build(args) {
            const node: Record<string, unknown> = { kind: kind.kind, ...fields };
            for (const slot of slots)
              if (slot.optional && slot.type === "expr") delete node[slot.name];
            // The emitter tells a missing delimiter by null.
            if (kind.kind === "joinText") node["delimiter"] = null;
            for (const part of parts) {
              const index = varying.indexOf(part);
              const value = index < 0 ? fixed(`${kind.kind}.${part}`) : (args[index] as Expr);
              const [field, position] = part.split("#") as [string, string | undefined];
              if (position === undefined) node[field] = value;
              else node[field] = [...((node[field] as Expr[] | undefined) ?? []), value];
            }
            return node as unknown as Expr | Cond;
          },
        });
      }
    }
  }
  return out;
}

/** The expression fields, a list field as "args#1", "args#2" once per possible length. */
function argumentLists(
  kind: Kind,
  slots: readonly Slot[],
  fields: Readonly<Record<string, unknown>>,
): string[][] {
  let lists: string[][] = [[]];
  for (const slot of slots) {
    if (slot.type === "expr") {
      lists = lists.map((list) => [...list, slot.name]);
      continue;
    }
    const counts = ARGUMENTS[kind.kind] ?? ARGUMENTS[`${kind.kind}:${String(fields["fn"])}`];
    if (counts === undefined)
      throw new Error(`${kind.kind}.${slot.name}: list lengths in ARGUMENTS`);
    lists = lists.flatMap((list) =>
      counts.map((n) => [...list, ...Array.from({ length: n }, (_, i) => `${slot.name}#${i + 1}`)]),
    );
  }
  return lists;
}

function fixed(field: string): Expr {
  const sample = SAMPLES.find(({ name }) => name === FIXED[field]);
  if (sample?.value == null) throw new Error(`FIXED ${field}: no such value`);
  return sample.value;
}

/** One result: `@probe|row|column|<what>`; the text comes last, as it may contain anything. */
const tell = (...what: Expr[]): Stmt =>
  send(player(), fmt("@", localVar("probe"), "|", row, "|", column, "|", ...what));
/** Most combinations give nothing, which goes without saying unless `all` is 1. */
const tellNothing = (): Stmt[] => [ifElse(equals(all, 1), [tell(str("-"))])];

/** How to look at one kind of result, in three steps so that many nodes can share the outer two. */
interface Judge<Node> {
  reset: readonly Stmt[];
  evaluate(node: Node): readonly Stmt[];
  tell: readonly Stmt[];
}

const result = localVar("result");
const results = localList("result");
const verdict = localVar("verdict");

const VALUE: Judge<Expr> = {
  reset: [deleteVar(result)],
  evaluate: (node) => [set(result, node)],
  tell: [
    ifElse(
      isSet(result),
      [
        deleteVar(localVar("type")),
        set(localVar("type"), typeOf(result)),
        // Numbers print with two decimals; this shows more of them.
        deleteVar(localVar("exact")),
        set(localVar("exact"), times(result, 1000000)),
        tell(str("="), localVar("type"), str("|"), localVar("exact"), str("|"), result),
      ],
      tellNothing(),
    ),
  ],
};

const LIST: Judge<Expr> = {
  reset: [deleteVar(results)],
  evaluate: (node) => [set(results, node)],
  tell: [
    set(localVar("size"), listSize(results)),
    ifElse(equals(localVar("size"), 0), tellNothing(), [
      tell(str("*"), localVar("size"), str("|"), str("|"), results),
    ]),
  ],
};

/** T when the condition holds, N when its negated wording does. */
const CONDITION: Judge<Cond> = {
  reset: [set(verdict, "")],
  evaluate: (node) => [
    ifElse(node, [set(verdict, "T")]),
    // Without an else branch, `not` uses the negated wording.
    // chance has no such wording.
    ...(node.kind === "chance"
      ? [ifElse(node, [set(verdict, verdict)], [set(verdict, fmt(verdict, "N"))])]
      : [ifElse(not(node), [set(verdict, fmt(verdict, "N"))])]),
  ],
  tell: [
    ifElse(equals(verdict, "N"), tellNothing(), [tell(str("?"), str("|"), str("|"), verdict)]),
  ],
};

/** `body` for each number up to `count`, from the number `counter` already has. */
const loop = (counter: ReturnType<typeof localVar>, count: number, body: Stmt[]): Stmt[] => [
  whileLoop(lessThan(counter, count), [add(counter, 1), ...body]),
];

const load = (index: number, axis: "values" | "lists", counter: Expr, field: string): Stmt[] => {
  if (axis === "values") {
    return [
      set(localVar(`slot${index}`), memoryVar("sample", counter)),
      ...(OMITTED[field] ?? []).map((name) =>
        ifElse(equals(counter, VALUE_NAMES.indexOf(name) + 1), [
          deleteVar(localVar(`slot${index}`)),
        ]),
      ),
    ];
  }
  return [
    deleteVar(localList(`slot${index}`)),
    set(localList(`slot${index}`), call("parity_list", counter)),
  ];
};

export function buildProgram(catalog: readonly Kind[]): Program {
  const engineOnly = engineOnlyKinds();
  const skipped = new Map<string, string>();
  const refused = new Map<string, string>();
  const probes: Probe[] = [];
  const commands: TopLevel[] = [];

  for (const kind of catalog) {
    if (engineOnly.has(kind.kind)) skipped.set(kind.kind, "engine-only");
    const reason = NOT_CALLED[kind.kind];
    if (reason !== undefined) skipped.set(kind.kind, reason);
    if (skipped.has(kind.kind)) continue;

    const name = `parity${commands.length + 1}`;
    const body: Stmt[] = [
      set(localVar("probe"), argument(1)),
      set(row, argument(2)),
      set(column, argument(3)),
      set(all, argument(4)),
    ];
    const probe = (
      shape: Shape,
      form: Probe["form"],
      rows: readonly string[],
      columns: readonly string[],
      fields: Probe["fields"],
      statements: Stmt[],
    ): void => {
      const number = probes.filter((p) => p.command === name).length + 1;
      probes.push({
        command: name,
        number,
        name: shape.name,
        kind: kind.kind,
        section: kind.section,
        form,
        rows,
        columns,
        fields,
      });
      body.push(ifElse(equals(localVar("probe"), number), statements));
    };
    const judge = (nodes: readonly (Expr | Cond)[], form: Probe["form"]): Stmt[] => {
      const { reset, evaluate, tell } = (
        kind.section === "cond" ? CONDITION : PLURAL.has(kind.kind) ? LIST : VALUE
      ) as Judge<Expr | Cond>;
      const inText = (node: Expr | Cond): Expr | Cond =>
        form === "text" ? fmt("<", node as Expr, ">") : node;
      // Several nodes: one for each column.
      const steps = nodes.length === 1 ? evaluate(inText(nodes[0] as Expr)) : [];
      const choice = nodes.map((node, i) => ifElse(equals(column, i + 1), evaluate(node)));
      return [...reset, ...steps, ...(nodes.length === 1 ? [] : choice), ...tell];
    };
    /** Whether the node has a .sk form at all with these operands. */
    const emits = (node: Expr | Cond, what: string): boolean => {
      try {
        if (kind.section === "cond") emitLeafCond(node as Cond, false);
        else emitValue(node as Expr);
        return true;
      } catch (error) {
        refused.set(what, (error as Error).message);
        return false;
      }
    };
    /** Rows and columns in two loops; the column starts over after the first row. */
    const table = (rows: number, columns: number, onRow: Stmt[], onColumn: Stmt[]): Stmt[] =>
      loop(row, rows, [
        ...onRow,
        ...loop(column, columns, onColumn),
        send(player(), fmt("@", localVar("probe"), "|", row, "|done")),
        set(column, 0),
      ]);

    for (const shape of shapes(kind)) {
      const [first, second] = shape.fields;
      const forms: Probe["form"][] =
        kind.section === "expr" && !PLURAL.has(kind.kind) && second === undefined
          ? ["variable", "text"]
          : ["variable"];
      for (const form of forms) {
        const node = shape.build(shape.fields.map((_, i) => slotVar(i)));
        if (!emits(node, `${shape.name}, ${form}`)) continue;
        if (first === undefined) {
          probe(shape, form, ["-"], ["-"], {}, table(1, 1, [], judge([node], form)));
        } else if (second === undefined) {
          probe(
            shape,
            form,
            ["-"],
            VALUE_NAMES,
            { column: first },
            table(
              1,
              SAMPLES.length,
              [],
              [...load(0, "values", column, `${kind.kind}.${first}`), ...judge([node], form)],
            ),
          );
        } else {
          probe(
            shape,
            form,
            VALUE_NAMES,
            VALUE_NAMES,
            { row: first, column: second },
            table(SAMPLES.length, SAMPLES.length, load(0, "values", row, `${kind.kind}.${first}`), [
              ...load(1, "values", column, `${kind.kind}.${second}`),
              ...judge([node], form),
            ]),
          );
        }
      }
      // A list in each of the fields, the other one from a variable.
      shape.fields.forEach((field, listed) => {
        const node = shape.build(
          shape.fields.map((_, i) => (i === listed ? slotList(i) : slotVar(i))),
        );
        if (!emits(node, `${shape.name}, list as ${field}`)) return;
        const other = shape.fields[1 - listed];
        probe(
          shape,
          "list",
          LIST_NAMES,
          other === undefined ? ["-"] : VALUE_NAMES,
          { row: field, ...(other === undefined ? {} : { column: other }) },
          table(
            LISTS.length,
            other === undefined ? 1 : SAMPLES.length,
            load(listed, "lists", row, ""),
            [
              ...(other === undefined
                ? []
                : load(1 - listed, "values", column, `${kind.kind}.${other}`)),
              ...judge([node], "list"),
            ],
          ),
        );
      });
      // Written out in the expression: Skript sees the type while it loads.
      if (first !== undefined && second === undefined) {
        const samples = DIRECT.filter((sample) =>
          emits(shape.build([sample.value]), `${shape.name}, direct, ${sample.name}`),
        );
        const nodes = samples.map((sample) => shape.build([sample.value]));
        probe(
          shape,
          "direct",
          ["-"],
          samples.map(({ name: value }) => value),
          { column: first },
          table(1, samples.length, [], judge(nodes, "direct")),
        );
      }
    }
    commands.push(
      command(
        name,
        [cmdArg("integer"), cmdArg("integer"), cmdArg("integer"), cmdArg("integer")],
        body,
      ),
    );
  }

  return { script: script(drop(), setup(), lists(), ...commands), probes, skipped, refused };
}

const sampleVar = (number: number): ReturnType<typeof memoryVar> =>
  memoryVar("sample", str(String(number)));

const droppedItem = sampleVar(VALUE_NAMES.indexOf(DROPPED_ITEM) + 1);

/** The bot throws one item away before the setup, and it is kept. */
function drop(): TopLevel {
  return onDrop([set(droppedItem, droppedItemEntity()), send(player(), "@dropped")]);
}

/** `/paritysetup <name of nobody>`: puts the values into variables. */
function setup(): TopLevel {
  return command(
    "paritysetup",
    [cmdArg("offlinePlayer")],
    [
      // away from the bot, which would pick it up
      teleport(droppedItem as never, location(8.5, -60, 4.5)),
      ...SAMPLES.flatMap((sample, i): Stmt[] => [
        ...(sample.before ?? []),
        ...(sample.value === null ? [] : [set(sampleVar(i + 1), sample.value)]),
      ]),
      send(player(), "@ready"),
    ],
  );
}

/** The lists, by number. */
function lists(): TopLevel {
  const list = localList("list");
  return defineFunction("parity_list", [param("number", "number")], "objects", [
    ...LISTS.flatMap((names, i) =>
      names.length === 0
        ? []
        : ifElse(
            equals(localVar("number"), i + 1),
            names.map((entry) => listAdd(list, sampleVar(VALUE_NAMES.indexOf(entry) + 1))),
          ),
    ),
    returnValue(list),
  ]);
}
