import type { BoolExpr, Expr, NumExpr, TextExpr, TopLevel } from "../../ast.js";
import type { Value } from "../../builder.js";
import { TABLE_HANDLE_BRAND, isExprValue, toExpr, withLoc } from "../../builder.js";
import type { TableValue, TableValueType } from "./ast.js";

export type { TableValue, TableValueType } from "./ast.js";

/**
 * The result type of a table lookup: decided by the table's
 * value type — a number table reads as NumExpr, a text table
 * as TextExpr, a boolean table as BoolExpr.
 */
export type TableResult<V> = V extends number
  ? NumExpr
  : V extends string
    ? TextExpr
    : V extends boolean
      ? BoolExpr
      : Expr;

/**
 * The widened value type a fallback literal may be: an inline
 * table infers literal value types ({ bread: 5 } gives
 * V = 5), but a fallback of 0 must still be writable.
 */
export type TableFallback<V> = V extends number
  ? number
  : V extends string
    ? string
    : V extends boolean
      ? boolean
      : TableValue;

/**
 * A handle for one build-time read-only table (feedback #8):
 * the definition to include in script() (the handle itself is
 * accepted there too) and the lookup builder.
 */
export interface TableHandle<V extends TableValue = TableValue> {
  /** The TopLevel tableDef for this table; script() also accepts the handle itself. */
  readonly definition: TopLevel;
  /**
   * Look up `key` (a literal or an expression): the entry's
   * value, or no value when the key is absent. With `fallback`,
   * the fallback stands in for a miss instead.
   */
  get(key: string | number | Expr, fallback?: TableFallback<V> | Expr): TableResult<V>;
}

/**
 * The engine's number form (whole numbers bare, others at most
 * two decimals): two numeric keys collide exactly when their
 * forms here collide, as they do under the variable-index
 * rules in both runtimes.
 */
function formatTableNumber(n: number): string {
  if (Number.isFinite(n) && Number.isInteger(n) && Math.abs(n) < 1e15) {
    return String(Math.trunc(n));
  }
  let formatted = n.toFixed(2);
  if (formatted.includes(".")) {
    formatted = formatted.replace(/0+$/, "").replace(/\.$/, "");
  }
  return formatted;
}

/** The lookup form of a key: lowercase, with numeric texts canonicalized (the variable-index rules). */
function tableKeyForm(key: string): string {
  const numeric = key.trim() === "" ? NaN : Number(key);
  return Number.isFinite(numeric) ? formatTableNumber(numeric) : key.toLowerCase();
}

function requireTableName(name: string): string {
  if (typeof name !== "string" || name.trim() === "") {
    throw new RangeError("table name must be a non-empty string");
  }
  if (name.startsWith("-")) {
    throw new RangeError(
      'table name must not start with "-": the prefix is added internally for its storage',
    );
  }
  if (/[\s"%{}:*]/.test(name)) {
    // The name becomes the {-name::key} storage prefix in the
    // emitted .sk, where these characters break the variable
    // name (a ":" truncates at the colon, quotes and % break
    // message interpolations — probed on Skript 2.17.1).
    throw new RangeError(`table name must not contain whitespace or any of "%{}:: ${name}`);
  }
  return name;
}

/** The build-time key rules, shared by entries and literal lookup keys. */
function requireTableKey(tableName: string, key: string): void {
  if (key === "") {
    throw new RangeError(`table "${tableName}" must not have an empty key`);
  }
  if (key.trim() !== key) {
    throw new RangeError(
      `table "${tableName}": key must not have leading or trailing whitespace: ${JSON.stringify(key)}`,
    );
  }
  if (/["%{}:*]/.test(key)) {
    throw new RangeError(`table "${tableName}": key must not contain ", %, {, }, * or :: ${key}`);
  }
  if (/[\u0000-\u001f\u007f-\u009f]/.test(key)) {
    // A control character (a newline, a tab, ...) would split
    // the emitted `set {-name::key}` line in the .sk file.
    throw new RangeError(
      `table "${tableName}": key must not contain control characters: ${JSON.stringify(key)}`,
    );
  }
}

/**
 * The constant text of a literal key expression (`str(...)`,
 * or a `fmt(...)` whose parts are all literals), or undefined
 * for a genuinely runtime key. A constant key is a literal key
 * however it was written, so it takes the literal-key rules
 * and emits in the bare canonical form — a quoted runtime
 * index would miss the canonical entry under Skript and
 * break inside a message interpolation.
 */
function literalKeyText(keyExpr: Expr): string | undefined {
  if (keyExpr.kind === "string") return keyExpr.value;
  if (keyExpr.kind !== "format") return undefined;
  let text = "";
  for (const part of keyExpr.parts) {
    if (typeof part === "string") text += part;
    else if (part.kind === "string") text += part.value;
    else if (part.kind === "number") text += String(part.value);
    else if (part.kind === "boolean") text += String(part.value);
    else if (part.kind === "item") text += part.name;
    else return undefined;
  }
  return text;
}

/**
 * Define a build-time read-only table (feedback #8):
 * `const price = table("price", { bread: 5, apple: 3 })`, then
 * `price.get(id)` wherever the price is needed. All values
 * must share one scalar type (string, number or boolean); the
 * handle's lookups are typed from it. Keys match by the
 * variable-index rules (case-insensitive; literal numeric
 * keys canonicalize the way JavaScript reads a number, so
 * "05" and 5 are one key and "0x10" is the 16 key, while a runtime text key
 * is used verbatim), so two keys that differ only
 * by case or numeric form are a build error. Include the
 * handle (or its definition) in script(): under Skript the
 * definition emits one `on load` trigger filling memory-only
 * variables, in the engine one map allocated at load — either
 * way the entries are stored once, however often they are
 * read, instead of a when-chain per lookup.
 */
export function table<V extends TableValue>(
  name: string,
  entries: Readonly<Record<string, V>>,
): TableHandle<V> {
  const validName = requireTableName(name);
  const pairs = Object.entries(entries ?? {});
  if (pairs.length === 0) {
    throw new RangeError(`table "${validName}" needs at least one entry`);
  }
  let valueType: TableValueType | undefined;
  const seen = new Map<string, string>();
  for (const [key, value] of pairs) {
    requireTableKey(validName, key);
    const kind = typeof value;
    if (kind !== "string" && kind !== "number" && kind !== "boolean") {
      throw new TypeError(
        `table "${validName}": entry "${key}" must be a string, number or boolean`,
      );
    }
    if (kind === "number" && !Number.isFinite(value)) {
      throw new RangeError(`table "${validName}": entry "${key}" must be a finite number`);
    }
    const entryType: TableValueType = kind === "string" ? "text" : (kind as TableValueType);
    if (valueType === undefined) {
      valueType = entryType;
    } else if (valueType !== entryType) {
      throw new RangeError(
        `table "${validName}": all values must have the same type (entry "${key}" is ${entryType}, earlier entries are ${valueType})`,
      );
    }
    const form = tableKeyForm(key);
    const prior = seen.get(form);
    if (prior !== undefined) {
      throw new RangeError(
        `table "${validName}": keys "${prior}" and "${key}" are the same lookup key (keys are case-insensitive)`,
      );
    }
    seen.set(form, key);
  }
  const definition = withLoc({
    kind: "tableDef",
    name: validName,
    entries: pairs as readonly (readonly [string, V])[],
    valueType: valueType as TableValueType,
  });
  const get = (key: string | number | Expr, fallback?: TableFallback<V> | Expr): TableResult<V> => {
    if (typeof key === "string") requireTableKey(validName, key);
    if (typeof key === "number" && !Number.isFinite(key)) {
      throw new RangeError(`table "${validName}".get: the key must be a finite number`);
    }
    let keyExpr = toExpr(key as Value);
    if (!isExprValue(keyExpr)) {
      throw new TypeError(
        `table "${validName}".get: the key must be a string, number or expression`,
      );
    }
    const literalText = literalKeyText(keyExpr);
    if (literalText !== undefined) {
      requireTableKey(validName, literalText);
      keyExpr = { kind: "string", value: literalText };
    }
    if (fallback === undefined) {
      return { kind: "tableGet", name: validName, key: keyExpr } as TableResult<V>;
    }
    return {
      kind: "tableGet",
      name: validName,
      key: keyExpr,
      fallback: toExpr(fallback as Value),
    } as TableResult<V>;
  };
  const handle: TableHandle<V> = {
    definition,
    get,
    [TABLE_HANDLE_BRAND]: true as const,
  } as TableHandle<V>;
  return handle;
}
