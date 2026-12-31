import type { Emitters } from "../../emit-core.js";
import { emitValue, own } from "../../emit-core.js";
import type { Nodes } from "./ast.js";

export const emitters: Emitters<Nodes> = {
  expr: {
    textLength: (e) => `length of ${emitValue(e.target)}`,
    substring: (e) =>
      `substring of ${emitValue(e.target)} from ${emitValue(e.from)} to ${emitValue(e.to)}`,
    firstChars: (e) => `first ${emitValue(e.count)} characters of ${emitValue(e.target)}`,
    lastChars: (e) => `last ${emitValue(e.count)} characters of ${emitValue(e.target)}`,
    charAt: (e) => `character at ${emitValue(e.index)} in ${emitValue(e.target)}`,
    upperCase: (e) => `${emitValue(e.target)} in uppercase`,
    lowerCase: (e) => `${emitValue(e.target)} in lowercase`,
    // In parentheses it can be a part of any expression or condition (probed).
    parseNumber: (e) => `(${emitValue(e.target)} parsed as number)`,
    splitText: (e) =>
      `split ${emitValue(e.target)} at ${emitValue(e.delimiter)}${e.caseSensitive ? " with case sensitivity" : ""}`,
    joinText: (e) =>
      e.delimiter === null
        ? `join ${emitValue(e.source)}`
        : `join ${emitValue(e.source)} with ${emitValue(e.delimiter)}`,
    coloredText: (e) => `colored ${emitValue(e.target)}`,
    formattedText: (e) => `formatted ${emitValue(e.target)}`,
    uncoloredText: (e) => `uncolored ${emitValue(e.target)}`,
    unformattedText: (e) => `unformatted ${emitValue(e.target)}`,
  },
  cond: {
    contains: (c, negated) =>
      negated
        ? `${emitValue(c.container)} does not contain ${emitValue(c.item)}`
        : `${emitValue(c.container)} contains ${emitValue(c.item)}`,
    startsWith: (c, negated) =>
      negated
        ? `${emitValue(c.target)} does not start with ${emitValue(c.prefix)}`
        : `${emitValue(c.target)} starts with ${emitValue(c.prefix)}`,
    endsWith: (c, negated) =>
      negated
        ? `${emitValue(c.target)} does not end with ${emitValue(c.suffix)}`
        : `${emitValue(c.target)} ends with ${emitValue(c.suffix)}`,
  },
  stmt: {
    textReplace: (s, prefix, path) => [
      own(
        `${prefix}replace ${s.firstOnly ? "first" : "all"} ${emitValue(s.find)} in ${emitValue(s.target)} with ${emitValue(s.replacement)}${s.caseSensitive ? " with case sensitivity" : ""}`,
        path,
        s.loc,
      ),
    ],
  },
};
