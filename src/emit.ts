import type { Cond, EventKind, Expr, Script, Stmt, TopLevel } from "./ast.js";
import type { OwnedLine } from "./emit-core.js";
import { emitTop, installEmitters } from "./emit-core.js";
import type { LineMapping } from "./source-map.js";

import * as features from "./features/emitters.js";

export {
  condKinds,
  ENGINE_ONLY_FILTER_SLOTS,
  engineOnlyEvents,
  engineOnlyKinds,
  leafCondKinds,
} from "./emit-core.js";

installEmitters(Object.values(features));

/** The kinds that some feature in features/emitters.ts has an emitter for. */
type Emitted<Section extends string> = (typeof features)[keyof typeof features] extends infer F
  ? F extends { readonly [S in Section]: infer Table }
    ? keyof Table
    : never
  : never;

/** The kinds whose feature is missing from features/emitters.ts. */
interface Missing {
  expr: Exclude<Expr["kind"], Emitted<"expr">>;
  cond: Exclude<Cond["kind"], Emitted<"cond">>;
  stmt: Exclude<Stmt["kind"], Emitted<"stmt">>;
  event: Exclude<EventKind, Emitted<"event">>;
  top: Exclude<TopLevel["kind"], Emitted<"top"> | "event">;
}
// Type-checks only while nothing is missing.
const complete: [Missing[keyof Missing]] extends [never] ? true : Missing = true;
void complete;

/** Result of emitting a script together with its line mappings. */
export interface EmitResult {
  code: string;
  lines: LineMapping[];
}

/** Emit Skript source and, for every emitted line, which AST node and TS call site produced it. */
export function emitWithMap(script: Script): EmitResult {
  const owned: OwnedLine[] = [];
  script.body.forEach((top, i) => {
    if (i > 0) owned.push({ text: "", node: "" });
    owned.push(...emitTop(top, `body[${i}]`));
  });
  const code = owned.map((l) => l.text).join("\n") + "\n";
  const lines: LineMapping[] = owned.map((l, i) => {
    const base: LineMapping = { line: i + 1, node: l.node };
    return l.loc === undefined ? base : { ...base, ts: l.loc };
  });
  return { code, lines };
}

export function emit(script: Script): string {
  return emitWithMap(script).code;
}
