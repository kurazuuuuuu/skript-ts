/**
 * A view of IR JSON in which builtin extension nodes (namespace
 * "skript-ts") read like the node kinds they replaced: an
 * extStmt / extExpr / extCond with id "skript-ts:cfR2Put" becomes
 * `{ kind: "cfR2Put", ...args }`, and an extEvent becomes
 * `{ kind: "event", event: <name>, body }`. Tests written against
 * the old shapes can keep their assertions; tests of the ext shape
 * itself read the raw IR.
 */
export function builtinView(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(builtinView);
  if (value === null || typeof value !== "object") return value;
  const node = value as Record<string, unknown>;
  const id = node["id"];
  const kind = node["kind"];
  if (typeof id === "string" && id.startsWith("skript-ts:")) {
    const name = id.slice("skript-ts:".length);
    if (kind === "extEvent") {
      return { kind: "event", event: name, body: builtinView(node["body"]) };
    }
    if (kind === "extStmt" || kind === "extExpr" || kind === "extCond") {
      const args = builtinView(node["args"] ?? {}) as Record<string, unknown>;
      return { kind: name, ...args };
    }
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(node)) out[k] = builtinView(v);
  return out;
}
