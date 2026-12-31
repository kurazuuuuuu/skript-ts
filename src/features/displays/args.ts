import type { Expr, NumArg, TextExprInput } from "../../ast.js";
import { toNumExpr } from "../../builder.js";

// Checks of plain arguments, shared by the displays and the interactions.

/** A number slot. Only plain numbers can be checked here; the runtimes clamp the others. */
export function numberArg(
  what: string,
  value: NumArg,
  min: number,
  max: number,
  whole = false,
): Expr {
  if (
    typeof value === "number" &&
    !(value >= min && value <= max && Number.isFinite(value) && (!whole || Number.isInteger(value)))
  ) {
    const range =
      max === Infinity
        ? min === -Infinity
          ? ""
          : ` of at least ${min}`
        : ` from ${min} to ${max}`;
    throw new RangeError(
      `${what} must be a ${whole ? "whole" : "finite"} number${range}, got ${value}`,
    );
  }
  return toNumExpr(value);
}

export function textArg(value: string | TextExprInput): Expr {
  return typeof value === "string" ? { kind: "string", value } : value;
}

export function tagArg(owner: string, tag: string | TextExprInput): Expr {
  if (typeof tag === "string" && tag.trim() === "") {
    throw new RangeError(`${owner} tag must be a non-empty string`);
  }
  return textArg(tag);
}
