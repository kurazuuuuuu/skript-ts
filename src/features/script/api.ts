import type { Script, TopLevel } from "../../ast.js";
import { isFnHandle, isTableHandle } from "../../builder.js";
import type { FnHandle } from "../functions/api.js";
import type { TableHandle } from "../tables/api.js";

/**
 * Construct a script from top-level declarations. Typed function
 * handles (from defineFn) and table handles (from table()) are
 * accepted directly wherever their definition belongs: each
 * handle is unwrapped to its .definition, which is also where
 * the unwrapping happens for everything downstream (emit / IR
 * read the Script body only).
 */
export function script(...body: (TopLevel | FnHandle<any, any> | TableHandle<any>)[]): Script {
  return {
    kind: "script",
    body: body.map((item) => (isFnHandle(item) || isTableHandle(item) ? item.definition : item)),
  };
}

/**
 * Declare a script's load order (feedback B4): the engine
 * loads scripts in ascending declared order (undeclared
 * scripts count as 0; ties fall back to the relative path),
 * which fixes same-priority event handler order, duplicate
 * definition resolution and periodical scheduling order
 * across files without encoding it in file names. Skript
 * loads .sk files in filename order and has no equivalent —
 * the declaration is engine-only metadata in the IR, and
 * the emitted .sk is unchanged.
 */
export function loadOrder(order: number, value: Script): Script {
  if (!Number.isFinite(order)) {
    throw new RangeError("load order must be a finite number");
  }
  return { ...value, loadOrder: order };
}
