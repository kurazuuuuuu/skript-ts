import type { Expr } from "../../ast.js";
import type { Emitters } from "../../emit-core.js";
import { emitValue, own } from "../../emit-core.js";
import type { Nodes, TableValue } from "./ast.js";

function literalExpr(value: TableValue): Expr {
  if (typeof value === "string") return { kind: "string", value };
  if (typeof value === "number") return { kind: "number", value };
  return { kind: "boolean", value };
}

/**
 * Whether a key can be written bare as a variable index
 * (`{-price::big mac}`): probed on Skript 2.17.1 — bare keys
 * read back in every position, including inside message
 * interpolations, where the quoted form (`%"bread"%`) cannot
 * be parsed. The builder rejects keys outside this shape, so
 * the quoted fallback here only guards hand-built nodes.
 */
function isBareSafeKey(key: string): boolean {
  return key !== "" && key.trim() === key && !/["%{}:]/.test(key);
}

/**
 * The canonical numeric form of a key (whole numbers bare,
 * others at most two decimals — the engine's indexSegment
 * form): both stored entries and literal lookups are written
 * in it, so "05", "5.0" and 5 all land on the same Skript
 * index segment the engine computes.
 */
function formatCanonicalNumber(n: number): string {
  if (Number.isFinite(n) && Number.isInteger(n) && Math.abs(n) < 1e15) {
    return String(Math.trunc(n));
  }
  let formatted = n.toFixed(2);
  if (formatted.includes(".")) {
    formatted = formatted.replace(/0+$/, "").replace(/\.$/, "");
  }
  return formatted;
}

function canonicalBareKey(key: string): string {
  const numeric = key.trim() === "" ? NaN : Number(key);
  return Number.isFinite(numeric) ? formatCanonicalNumber(numeric) : key;
}

function indexText(key: string): string {
  return isBareSafeKey(key)
    ? canonicalBareKey(key)
    : `%${emitValue({ kind: "string", value: key })}%`;
}

export const emitters: Emitters<Nodes> = {
  expr: {
    // The entries live in memory-only variables ({-name::*}:
    // never saved, rebuilt by the definition's on-load trigger
    // below), so a lookup is an indexed variable read — with a
    // fallback, the parenthesized otherwise form.
    tableGet: (e) => {
      // Literal keys go bare in every position (a %-wrapped
      // literal — text or number — does not parse inside a
      // message interpolation, probed on 2.17.1); expression
      // keys keep the wrapped form.
      const segment =
        e.key.kind === "string" && isBareSafeKey(e.key.value)
          ? canonicalBareKey(e.key.value)
          : e.key.kind === "number"
            ? formatCanonicalNumber(e.key.value)
            : e.key.kind === "boolean"
              ? String(e.key.value)
              : `%${emitValue(e.key)}%`;
      const base = `{-${e.name}::${segment}}`;
      return e.fallback === undefined ? base : `(${base} otherwise ${emitValue(e.fallback)})`;
    },
  },
  top: {
    // The delete first matters across a script reload: memory
    // variables survive it, so without it an entry removed
    // from the table would keep reading under Skript while the
    // engine (which reallocates its map per load) reads a miss.
    tableDef: (t, path) => [
      own("on load:", path, t.loc),
      own("    delete {-" + t.name + "::*}" + "", path, t.loc),
      ...t.entries.map(([key, value]) =>
        own(
          `    set {-` + `${t.name}::${indexText(key)}}` + ` to ${emitValue(literalExpr(value))}`,
          path,
          t.loc,
        ),
      ),
    ],
  },
};
