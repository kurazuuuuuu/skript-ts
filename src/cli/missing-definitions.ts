import type { Script, SourceLoc } from "../ast.js";
import type { CreatedNpc } from "../addons/npc/created.js";

/** A function or an actor that a script uses and no script defines. */
export interface MissingDefinition {
  what: "function" | "actor";
  name: string;
  /** The source file of the script that uses it. */
  relSource: string;
  /** The first place it is used: the statement, or what is around it. */
  loc?: SourceLoc;
}

type Use = Pick<MissingDefinition, "what" | "name">;

/** The functions and actors a node defines or uses. An actor id that is worked out at run time is unknown here. */
function roleOf(node: Readonly<Record<string, unknown>>): { defines?: Use; uses?: Use } {
  const { kind, name, id, args } = node;
  if (kind === "function") return { defines: { what: "function", name: String(name) } };
  if (kind === "callStmt" || kind === "functionCall") {
    return { uses: { what: "function", name: String(name) } };
  }
  const actorId = (args as { id?: unknown } | undefined)?.id;
  if (id === "skript-ts:defineActor") return { defines: { what: "actor", name: String(actorId) } };
  if (/^skript-ts:(actor|isActor|summonActor|removeActor)$/.test(String(id))) {
    const literal = actorId as { kind?: unknown; value?: unknown } | undefined;
    if (literal?.kind === "string") return { uses: { what: "actor", name: String(literal.value) } };
  }
  return {};
}

/**
 * Functions and actors that are used but defined nowhere in the project.
 * Each script is fine by itself, and the engine only logs a skipped call
 * when it gets there, or nothing at all for an actor. The usual reason is
 * a quest or a boss whose `definitions` are in no script.
 */
export function findMissingDefinitions(
  scripts: readonly { relSource: string; prog: Script }[],
): MissingDefinition[] {
  const defined = new Set<string>();
  const used = new Map<string, MissingDefinition>();
  const keyOf = ({ what, name }: Use): string => `${what} ${name}`;

  for (const { relSource, prog } of scripts) {
    const visit = (value: unknown, around: SourceLoc | undefined): void => {
      if (typeof value !== "object" || value === null) return;
      const node = value as Readonly<Record<string, unknown>>;
      const loc = (node.loc as SourceLoc | undefined) ?? around;
      const { defines, uses } = roleOf(node);
      if (defines !== undefined) defined.add(keyOf(defines));
      if (uses !== undefined) {
        const key = `${relSource} ${keyOf(uses)}`;
        if (!used.has(key)) {
          used.set(key, { ...uses, relSource, ...(loc === undefined ? {} : { loc }) });
        }
      }
      for (const [key, child] of Object.entries(node)) if (key !== "loc") visit(child, loc);
    };
    visit(prog.body, undefined);
  }
  return [...used.values()].filter((use) => !defined.has(keyOf(use)));
}

/** The warning for the output of the CLI. */
export function formatMissingDefinition({ what, name, relSource, loc }: MissingDefinition): string {
  const where = loc === undefined ? relSource : `${loc.file}:${loc.line}:${loc.column}`;
  const effect = what === "function" ? "the engine skips the call" : "it never appears";
  return `${where}: warning: no script of this project defines the ${what} "${name}", so ${effect} (are the definitions of a quest or a boss missing from script(...)?)`;
}

/**
 * NPCs of the project whose definitions are in no script, as warnings.
 * An id counts once, and as used whichever of its NPCs is in a script.
 */
export function findForgottenNpcs(
  progs: readonly Script[],
  npcs: readonly CreatedNpc[],
): readonly Required<CreatedNpc>[] {
  const placed = new Set(
    progs.flatMap(({ body }) => body.flatMap((entry) => roleOf({ ...entry }).defines?.name ?? [])),
  );
  const forgotten = new Map<string, Required<CreatedNpc>>();
  for (const { id, loc } of npcs) {
    if (loc !== undefined && !placed.has(`npc_${id}`)) forgotten.set(id, { id, loc });
  }
  return [...forgotten.values()];
}

/** The warning for the output of the CLI. */
export function formatForgottenNpc({ id, loc }: Required<CreatedNpc>): string {
  return `${loc.file}:${loc.line}:${loc.column}: warning: the NPC "${id}" is in no script of this project, so it never appears (put its definitions into one: script(...npc.definitions, ...))`;
}
