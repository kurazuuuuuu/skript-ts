/**
 * Values of the preview's static evaluation, and the operators
 * over them. The rules (missing operands, text equality, rounding,
 * number formatting) are the engine's; see docs/reference.md.
 */
import type { ArithOp, MathFn } from "../features/math/ast.js";
import type { FunctionTypeName } from "../features/functions/ast.js";
import type { Fill } from "./fill.js";
import { javaRound, type Shape } from "./region.js";

/** A value only the running server knows, and why. */
export class Unknown {
  constructor(readonly reason: string) {}
}

export interface LocationValue {
  type: "location";
  x: number;
  y: number;
  z: number;
  world: string;
}

export interface BlockValue {
  type: "block";
  x: number;
  y: number;
  z: number;
  world: string;
}

/** A player or entity. Where they all stand is the evaluator's to know: it changes. */
export interface EntityValue {
  type: "entity";
  player: boolean;
}

export type Value =
  | null
  | string
  | number
  | boolean
  | Unknown
  | LocationValue
  | BlockValue
  | EntityValue
  | { type: "world"; name: string }
  | { type: "item"; name: string }
  | { type: "shape"; shape: Shape; world: string }
  | { type: "fill"; fill: Fill }
  | readonly Value[];

export type ObjectValue = Extract<Value, { type: string }>;

export function isObject(value: Value): value is ObjectValue {
  return (
    typeof value === "object" &&
    value !== null &&
    !(value instanceof Unknown) &&
    !Array.isArray(value)
  );
}

export function isList(value: Value): value is readonly Value[] {
  return Array.isArray(value);
}

export function isLocation(value: Value): value is LocationValue {
  return isObject(value) && value.type === "location";
}

/** The first unknown among some values, if any: it decides the whole result. */
export function firstUnknown(...values: readonly Value[]): Unknown | null {
  for (const value of values) if (value instanceof Unknown) return value;
  return null;
}

/** A multi-value used where one value belongs: its only element, or nothing. */
export function scalar(value: Value): Value {
  return isList(value) ? (value.length === 1 ? (value[0] as Value) : null) : value;
}

/** The elements a value contributes to a list. */
export function spread(value: Value): readonly Value[] {
  if (value === null) return [];
  return isList(value) ? value : [value];
}

/** The engine's formatNumber: whole numbers bare, others at most two decimals, half up. */
export function formatNumber(n: number): string {
  if (Number.isNaN(n)) return "NaN";
  if (!Number.isFinite(n)) return n > 0 ? "Infinity" : "-Infinity";
  const rounded = Number.isInteger(n) ? n : roundDecimals(n, 2);
  return Object.is(rounded, -0) ? "-0" : String(rounded);
}

/** Round the shortest decimal form of `n` half away from zero, as Java's BigDecimal does. */
function roundDecimals(n: number, places: number): number {
  const shifted = shiftDecimal(Math.abs(n), places);
  return Math.sign(n) * shiftDecimal(Math.floor(shifted + 0.5), -places);
}

function shiftDecimal(n: number, by: number): number {
  const [mantissa, exponent = "0"] = String(n).split("e") as [string, string?];
  return Number(`${mantissa}e${Number(exponent) + by}`);
}

/** A value inside text. A missing value reads `<none>`. */
export function stringify(value: Value): string | Unknown {
  if (value === null) return "<none>";
  if (value instanceof Unknown || typeof value === "string") return value;
  if (typeof value === "number") return formatNumber(value);
  if (typeof value === "boolean") return String(value);
  if (isList(value)) {
    const parts: string[] = [];
    for (const element of value) {
      const text = stringify(element);
      if (text instanceof Unknown) return text;
      parts.push(text);
    }
    const last = parts.pop() ?? "";
    return parts.length === 0 ? last : `${parts.join(", ")} and ${last}`;
  }
  if (value.type === "world" || value.type === "item") return value.name;
  return new Unknown(`the text form of a ${value.type} is only known at run time`);
}

/** A product; whole numbers have no negative zero, as in the engine. */
function product(a: number, b: number): number {
  const isWhole = (n: number): boolean => Number.isInteger(n) && !Object.is(n, -0);
  const result = a * b;
  return result === 0 && isWhole(a) && isWhole(b) ? 0 : result;
}

/** How two numbers relate, as in the engine: less than 1e-10 apart is equal. Null when one is NaN. */
export function numberRelation(a: number, b: number): number | null {
  if (Number.isNaN(a) || Number.isNaN(b)) return null;
  return a === b || Math.abs(a - b) < 1e-10 ? 0 : a < b ? -1 : 1;
}

export function arithmetic(op: ArithOp, a: Value, b: Value): Value {
  const unknown = firstUnknown(a, b);
  if (unknown !== null) return unknown;
  if (op === "+" && typeof a === "string" && typeof b === "string") return a + b;
  if (op !== "mod") {
    if (a === null && typeof b === "number") a = 0;
    else if (b === null && typeof a === "number") b = 0;
  }
  if (typeof a !== "number" || typeof b !== "number") return null;
  switch (op) {
    case "+":
      return a + b;
    case "-":
      return a - b;
    case "*":
      return product(a, b);
    case "/":
      return a / b;
    case "mod":
      return a - Math.floor(a / b) * b;
  }
}

export function math(fn: MathFn, args: readonly Value[]): Value {
  const unknown = firstUnknown(...args);
  if (unknown !== null) return unknown;
  if (fn === "min" || fn === "max") {
    const numbers = args.filter((v) => typeof v === "number").filter((v) => !Number.isNaN(v));
    if (numbers.length === 0) return null;
    return fn === "min" ? Math.min(...numbers) : Math.max(...numbers);
  }
  const x = args[0];
  if (typeof x !== "number") return null;
  // Rounding never leaves a negative zero; + 0 takes its sign away.
  switch (fn) {
    case "floor":
      return Math.floor(x) + 0;
    case "ceil":
      return Math.ceil(x) + 0;
    case "abs":
      return Math.abs(x);
    case "sqrt":
      return Math.sqrt(x);
    case "round": {
      const places = typeof args[1] === "number" ? Math.trunc(args[1]) : 0;
      if (places === 0) return javaRound(x) + 0;
      if (places > 0) return Number.isFinite(x) && places <= 400 ? roundDecimals(x, places) + 0 : x;
      const scale = 10 ** -places;
      return javaRound(javaRound(x) / scale) * scale + 0;
    }
  }
}

/** Skript equality: texts ignore case, a missing value equals nothing. */
export function equalValues(a: Value, b: Value): boolean | Unknown {
  const unknown = firstUnknown(a, b);
  if (unknown !== null) return unknown;
  if (a === null || b === null) return false;
  const text = (value: Value): string | null =>
    typeof value === "string"
      ? value
      : isObject(value) && value.type === "item"
        ? value.name
        : null;
  const ta = text(a);
  const tb = text(b);
  if (isObject(a) && isObject(b) && a.type === "item" && b.type === "item" && ta === tb) {
    return new Unknown("whether two items are alike in everything is only known at run time");
  }
  if (ta !== null && tb !== null) return ta.toLowerCase() === tb.toLowerCase();
  // Blocks and entities also compare by type with texts and items.
  if ([a, b].some((v) => isObject(v) && (v.type === "block" || v.type === "entity"))) {
    if (ta !== null || tb !== null) {
      return new Unknown("comparing this value by its type is only possible at run time");
    }
  }
  if (typeof a === "number" && typeof b === "number") return numberRelation(a, b) === 0;
  if (typeof a !== typeof b) return false;
  if (!isObject(a) || !isObject(b)) return a === b;
  if (a.type !== b.type) return false;
  if (
    (a.type === "location" || a.type === "block") &&
    (b.type === "location" || b.type === "block")
  ) {
    return a.x === b.x && a.y === b.y && a.z === b.z && a.world === b.world;
  }
  if (a.type === "world" && b.type === "world") return a.name === b.name;
  return new Unknown(`comparing two ${a.type} values is only possible at run time`);
}

/** Does a value have a (singular) function parameter type? There are no conversions. */
export function hasType(type: FunctionTypeName, value: Value): boolean {
  if (value instanceof Unknown) return true;
  if (value === null) return false;
  switch (type) {
    case "number":
      return typeof value === "number";
    case "text":
      return typeof value === "string";
    case "boolean":
      return typeof value === "boolean";
    case "player":
      return isObject(value) && value.type === "entity" && value.player;
    case "location":
    case "block":
    case "item":
    case "entity":
      return isObject(value) && value.type === type;
    case "object":
      return true;
    default:
      return false;
  }
}

const PLURALS: Readonly<Partial<Record<FunctionTypeName, FunctionTypeName>>> = {
  numbers: "number",
  texts: "text",
  booleans: "boolean",
  players: "player",
  locations: "location",
  objects: "object",
  timespans: "timespan",
  dates: "date",
};

/** The element type of a plural type name, or null for a singular one. */
export function elementType(type: FunctionTypeName): FunctionTypeName | null {
  return PLURALS[type] ?? null;
}
