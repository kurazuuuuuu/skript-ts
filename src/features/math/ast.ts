import type { Expr } from "../../ast.js";

/** Represents a binary arithmetic operator. */
export type ArithOp = "+" | "-" | "*" | "/" | "mod";

/** Represents a built-in math function name. */
export type MathFn = "floor" | "ceil" | "round" | "abs" | "sqrt" | "min" | "max";

export type MathExpr =
  // Core-language arithmetic (phase 11): a binary operation over two
  // expressions. "+" also concatenates when both operands are texts;
  // "mod" is the mathematical remainder (Skript's mod() function).
  | { kind: "arith"; op: ArithOp; left: Expr; right: Expr }
  // Core-language randomness (phase 28): a fresh draw on every
  // evaluation — the original has no seed and no reproducibility,
  // and neither does the engine. randomNumber yields a real number
  // between the bounds; randomInteger yields a whole number.
  // Semantics were probed against the real Skript 2.17.1 (see
  // docs/reference.md): reversed bounds are swapped, the integer
  // draw fits fractional bounds inward (ceil / floor — see the
  // engine's randomBetween), and a missing or non-number bound
  // yields no value.
  | { kind: "randomNumber"; min: Expr; max: Expr }
  | { kind: "randomInteger"; min: Expr; max: Expr }
  // Core-language math functions (phase 29): Skript's built-in
  // numeric functions as one variadic node. floor / ceil / abs /
  // sqrt carry exactly one argument, round one or two (the value
  // and an optional decimal-places count), min / max one or more.
  // The semantics — including round's places rules and the
  // no-value treatment of missing or non-number operands — were
  // pinned by probes against the real Skript 2.17.1 and are
  // written up in docs/reference.md.
  | { kind: "math"; fn: MathFn; args: readonly Expr[] };

export type MathCond =
  // Core-language randomness (phase 28): the draw succeeds with
  // the given probability. The value is a FRACTION — chance(0.5)
  // is a 50% chance — which is the original's own percent model
  // (its `50%` literal is the number 0.5; probed). A missing or
  // non-number value never succeeds; a value of 1 or more always
  // succeeds. Every evaluation draws again (a while head re-draws
  // per iteration). The original has no negated .sk form for this
  // condition, so not(chance(...)) only lowers when the if has an
  // else branch (see emit.ts).
  { kind: "chance"; value: Expr };

/** What this feature adds to the AST (registered in ../nodes.ts). */
export interface Nodes {
  event: never;
  expr: MathExpr;
  cond: MathCond;
  stmt: never;
  top: never;
}
