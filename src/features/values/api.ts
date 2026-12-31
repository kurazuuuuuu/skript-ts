import type {
  BoolExpr,
  Expr,
  ItemExpr,
  NumExpr,
  PlayerExpr,
  SourceLoc,
  TextExpr,
} from "../../ast.js";
import type { ItemName } from "../../item-names.js";
import { captureLoc } from "../../loc.js";

/** Construct a player expression. */
export function player(): PlayerExpr {
  return { kind: "player" } as PlayerExpr;
}

/** Construct an event player expression. */
export function eventPlayer(): PlayerExpr {
  return { kind: "eventPlayer" } as PlayerExpr;
}

/** Construct an argument expression with a 1-based index. */
export function argument(index: number): Expr {
  if (!Number.isInteger(index) || index < 1)
    throw new RangeError("argument index must be a positive integer");
  return { kind: "argument", index };
}

/** Construct a string literal expression. */
export function str(value: string): TextExpr {
  return { kind: "string", value } as TextExpr;
}

/** Construct a number expression. */
export function num(value: number): NumExpr {
  return { kind: "number", value } as NumExpr;
}

/** Construct a boolean expression. */
export function bool(value: boolean): BoolExpr {
  return { kind: "boolean", value } as BoolExpr;
}

/**
 * Construct an item expression.
 *
 * `name` accepts any string: known names (the spaced lowercase
 * canonical forms, see ItemName) are offered as editor
 * completions, but aliases, namespaced ids and future-version
 * names stay legal through the plain-string arm. A near
 * miss of a known name fails the build with the call-site
 * location and a did-you-mean suggestion; any other unknown name
 * only warns, because Skript may still resolve it. In the engine
 * a name that resolves to no material is a warned no-op in paint
 * fills, the paint replace option and setBlockAt.
 */
export function item(name: ItemName | (string & {})): ItemExpr {
  const expr = { kind: "item", name } as ItemExpr;
  const loc: SourceLoc | undefined = captureLoc();
  if (loc !== undefined) (expr as { loc?: SourceLoc }).loc = loc;
  return expr;
}

/** Construct a format expression from parts. */
export function fmt(...parts: (string | Expr)[]): TextExpr {
  return { kind: "format", parts } as unknown as TextExpr;
}

/**
 * Construct a format expression with a tagged template: sugar
 * over fmt(). The cooked literal parts and the interpolated
 * values are interleaved into the same { kind: "format" } node
 * fmt() builds — Expr values become expression parts, while
 * string values and number / boolean values (via String(value))
 * merge into the adjacent literal text, and empty literal parts
 * are dropped. So t`a${x}b` builds (and emits) exactly
 * fmt("a", x, "b"), and `&` color codes in the literal parts
 * behave exactly as they do in fmt()'s string parts.
 */
export function t(
  strings: TemplateStringsArray,
  ...values: readonly (Expr | string | number | boolean)[]
): TextExpr {
  const parts: (string | Expr)[] = [];
  const pushLiteral = (text: string): void => {
    if (text === "") return;
    const last = parts[parts.length - 1];
    if (typeof last === "string") {
      parts[parts.length - 1] = last + text;
    } else {
      parts.push(text);
    }
  };
  for (let i = 0; i < strings.length; i++) {
    pushLiteral(strings[i]!);
    if (i < values.length) {
      const value = values[i]!;
      if (typeof value === "string") {
        pushLiteral(value);
      } else if (typeof value === "number" || typeof value === "boolean") {
        pushLiteral(String(value));
      } else {
        parts.push(value);
      }
    }
  }
  return { kind: "format", parts } as unknown as TextExpr;
}
