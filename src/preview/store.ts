/**
 * Variables during the preview's evaluation. A store knows which
 * of its contents it can vouch for: a global variable the script
 * has not set yet may hold anything on a real server.
 */
import { Unknown, formatNumber, spread, stringify, type Value } from "./values.js";

const CHANGED = "it depends on a condition or loop only known at run time";

export class Store {
  private values = new Map<string, Value>();
  /** Lists emptied by the script, whose contents are therefore fully known. */
  private cleared = new Set<string>();
  /** Names (or lists) that were written in a way the preview cannot follow. */
  private lost = new Map<string, Unknown>();

  /** `global` stores start with unknown contents; a trigger's locals start empty. */
  constructor(private readonly global: boolean) {}

  get(key: string): Value {
    const known = this.values.get(key);
    if (known !== undefined) return known;
    const lost = this.lost.get(key) ?? this.fateOfList(listOf(key));
    if (lost instanceof Unknown) return lost;
    if (!this.global || lost === "cleared") return null;
    return new Unknown(`global variable {${key}} is not set by the script before this point`);
  }

  /** What last happened to a list as a whole, or to one it is nested in. */
  private fateOfList(name: string | null): Unknown | "cleared" | undefined {
    for (let list = name; list !== null; list = listOf(list)) {
      const lost = this.lost.get(list);
      if (lost !== undefined) return lost;
      if (this.cleared.has(list)) return "cleared";
    }
    return undefined;
  }

  set(key: string, value: Value): void {
    this.values.set(key, value);
  }

  /** Mark a variable, or a whole list, as no longer known. */
  lose(key: string, reason: Unknown): void {
    this.values.delete(key);
    this.dropBelow(key);
    this.lost.set(key, reason);
  }

  /** Anything may have been written: vouch for nothing that is stored so far. */
  loseAll(): void {
    this.values.clear();
    this.cleared.clear();
    this.lost.clear();
  }

  private dropBelow(list: string): void {
    for (const names of [this.values, this.lost, this.cleared]) {
      for (const name of names.keys()) if (name.startsWith(`${list}::`)) names.delete(name);
    }
    this.lost.delete(list);
    this.cleared.delete(list);
  }

  clearList(name: string): void {
    const base = name.toLowerCase();
    this.dropBelow(base);
    this.cleared.add(base);
  }

  /** Whole-list assignment: the values land at indices 1..n. */
  assignList(name: string, value: Value): void {
    if (value instanceof Unknown) return this.lose(name.toLowerCase(), value);
    this.clearList(name);
    spread(value).forEach((element, i) => {
      if (element !== null) this.set(`${name.toLowerCase()}::${i + 1}`, element);
    });
  }

  /** `add x to {list::*}`: each value takes the smallest free positive index. */
  append(name: string, value: Value): void {
    const entries = this.entries(name);
    if (entries instanceof Unknown) return this.lose(name.toLowerCase(), entries);
    if (value instanceof Unknown) return this.lose(name.toLowerCase(), value);
    const used = new Set(entries.map(([index]) => index));
    let next = 1;
    for (const element of spread(value)) {
      while (used.has(next)) next++;
      used.add(next);
      this.set(`${name.toLowerCase()}::${next}`, element);
    }
  }

  /** The list's direct entries in Skript's iteration order. */
  entries(name: string): (readonly [string | number, Value])[] | Unknown {
    const base = name.toLowerCase();
    const fate = this.fateOfList(base);
    if (fate instanceof Unknown) return fate;
    // One entry that may or may not exist leaves the whole list open.
    for (const [key, why] of this.lost) {
      if (key.startsWith(`${base}::`) && !this.values.has(key)) return why;
    }
    if (this.global && fate !== "cleared") {
      return new Unknown(
        `global list {${base}::*} may hold entries from before (the script does not clear it first)`,
      );
    }
    const out: (readonly [string | number, Value])[] = [];
    for (const [key, value] of this.values) {
      if (!key.startsWith(`${base}::`) || value === null) continue;
      const index = key.slice(base.length + 2);
      if (!index.includes("::")) out.push([numeric(index) ?? index, value]);
    }
    return out.sort(([a], [b]) => {
      // The index -0 is one of its own, before 0.
      if (a === 0 && b === 0) return Number(Object.is(b, -0)) - Number(Object.is(a, -0));
      if (typeof a === "number" && typeof b === "number") return a - b;
      if (typeof a === "number") return 1;
      if (typeof b === "number") return -1;
      return a < b ? -1 : a > b ? 1 : 0;
    });
  }

  copy(): Store {
    const out = new Store(this.global);
    out.values = new Map(this.values);
    out.cleared = new Set(this.cleared);
    out.lost = new Map(this.lost);
    return out;
  }

  /** Become the contents of another store. */
  restore(from: Store): void {
    this.values = from.values;
    this.cleared = from.cleared;
    this.lost = from.lost;
  }

  /** After running both branches of an undecided `if`: keep only what they agree on. */
  mergeWith(other: Store): void {
    const reason = new Unknown(CHANGED);
    for (const key of new Set([...this.values.keys(), ...other.values.keys()])) {
      if (Object.is(this.get(key), other.get(key))) continue;
      // An entry only one branch has also leaves the list's extent open.
      const base = listOf(key);
      const oneSided = this.values.has(key) !== other.values.has(key);
      this.values.set(key, reason);
      if (base !== null && oneSided) this.lost.set(base, reason);
    }
    for (const [key, why] of other.lost) this.lost.set(key, why);
    for (const base of this.cleared) if (!other.cleared.has(base)) this.cleared.delete(base);
  }
}

/** The list a variable is an entry of, or null for a plain variable. */
function listOf(key: string): string | null {
  const cut = key.lastIndexOf("::");
  return cut < 0 ? null : key.slice(0, cut);
}

function numeric(text: string): number | null {
  const n = text.trim() === "" ? NaN : Number(text);
  return Number.isFinite(n) ? n : null;
}

/** The storage segment of one variable index: numbers and numeric texts share a form. */
export function indexSegment(index: Value): string | Unknown {
  if (index === null) return "";
  if (typeof index === "number") return formatNumber(index);
  const text = stringify(index);
  if (text instanceof Unknown) return text;
  const n = numeric(text);
  return n === null ? text.toLowerCase() : formatNumber(n);
}

/** The builder's table number form (whole numbers bare, others at most two decimals). */
function tableFormatNumber(n: number): string {
  if (Number.isFinite(n) && Number.isInteger(n) && Math.abs(n) < 1e15) {
    return String(Math.trunc(n));
  }
  let formatted = n.toFixed(2);
  if (formatted.includes(".")) {
    formatted = formatted.replace(/0+$/, "").replace(/\.$/, "");
  }
  return formatted;
}

/** The segment of a literal table key: the canonical entry form the emitter writes bare. */
export function tableLiteralSegment(index: Value): string | Unknown {
  if (typeof index === "number") return tableFormatNumber(index);
  const text = stringify(index);
  if (text instanceof Unknown) return text;
  const n = numeric(text);
  return n === null ? text.toLowerCase() : tableFormatNumber(n);
}

/** The segment of a runtime table key: numbers in plain form, other texts verbatim (lowercased) — "05" from a variable misses the 5 entry, as under Skript. */
export function tableRuntimeSegment(index: Value): string | Unknown {
  if (index === null) return "";
  if (typeof index === "number") return formatNumber(index);
  const text = stringify(index);
  return text instanceof Unknown ? text : text.toLowerCase();
}
