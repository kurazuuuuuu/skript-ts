import type { Expr } from "../../ast.js";
import type { Emitters } from "../../emit-core.js";
import { emitValue, own } from "../../emit-core.js";
import type { Nodes } from "./ast.js";

/** The `::%seg%` suffix(es) of a variable: none, one legacy `index`, or the multi-level `indices` list. */
function variableIndexSuffix(e: { index?: Expr; indices?: readonly Expr[] }): string {
  if (e.indices !== undefined) return e.indices.map(indexSegment).join("");
  return e.index !== undefined ? indexSegment(e.index) : "";
}

/**
 * A number or a plain word that is written out stands there bare: it is
 * the same entry, and Skript loads neither `{x::%4%}` nor, inside of a
 * text, `%{x::%"a"%}%`.
 */
function indexSegment(index: Expr): string {
  const bare = index.kind === "number" || (index.kind === "string" && /^[\w-]+$/.test(index.value));
  return bare ? `::${String(index.value)}` : `::%${emitValue(index)}%`;
}

export const emitters: Emitters<Nodes> = {
  expr: {
    variable: (e) => `{${e.name}${variableIndexSuffix(e)}}`,
    localVariable: (e) => `{_${e.name}${variableIndexSuffix(e)}}`,
  },
  cond: {
    isSet: (c, negated) =>
      negated ? `${emitValue(c.target)} is not set` : `${emitValue(c.target)} is set`,
  },
  stmt: {
    setVar: (s, prefix, path) => [
      own(`${prefix}set ${emitValue(s.variable)} to ${emitValue(s.value)}`, path, s.loc),
    ],
    addVar: (s, prefix, path) => [
      own(`${prefix}add ${emitValue(s.value)} to ${emitValue(s.variable)}`, path, s.loc),
    ],
    removeVar: (s, prefix, path) => [
      own(`${prefix}remove ${emitValue(s.value)} from ${emitValue(s.variable)}`, path, s.loc),
    ],
    deleteVar: (s, prefix, path) => [own(`${prefix}delete ${emitValue(s.target)}`, path, s.loc)],
  },
};
