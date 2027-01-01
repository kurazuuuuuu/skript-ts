/**
 * The expressions and conditions of the subset, read from the types in
 * src/ast.ts. A kind that a feature adds is in the list by itself, so
 * nobody has to remember this tool (tests/parity.test.ts complains when
 * the tool does not know how to call the new kind).
 */
import { join } from "node:path";
import { API, type Checker, SymbolFlags, type Type } from "typescript/sync";

/** One field of a node, such as `target: Expr` or `unit: "ticks" | "seconds"`. */
export interface Slot {
  name: string;
  optional: boolean;
  /** "expr", "exprs" (a list of them), "literals" (one of `literals`), or the type as it is written. */
  type: string;
  literals?: readonly (string | boolean)[];
}

export interface Kind {
  kind: string;
  section: "expr" | "cond";
  slots: readonly Slot[];
}

function slotOf(checker: Checker, name: string, optional: boolean, type: Type): Slot {
  const members = (type.isUnionType() ? type.getTypes() : [type]).filter(
    (member) => checker.typeToString(member) !== "undefined",
  );
  const literals = members.flatMap((member) =>
    member.isStringLiteralType() || member.isBooleanLiteralType() ? [member.value] : [],
  );
  if (literals.length === members.length && literals.length > 0) {
    return { name, optional, type: "literals", literals: literals.sort() };
  }
  const text = checker.typeToString(type).replace(/ \| undefined$/, "");
  const known: Readonly<Record<string, string>> = { Expr: "expr", "readonly Expr[]": "exprs" };
  // `Expr | null`: null is one more way to leave it out.
  if (text === "Expr | null") return { name, optional: true, type: "expr" };
  return { name, optional, type: known[text] ?? text };
}

export function readCatalog(rootDir: string): Kind[] {
  const api = new API({ cwd: rootDir });
  try {
    const config = join(rootDir, "tsconfig.json");
    const project = api.createSnapshot({ openProjects: [config] }).getConfiguredProject(config);
    const ast = project?.program.getSourceFile(join(rootDir, "src/ast.ts"));
    const module = ast && project?.checker.getSymbolAtLocation(ast);
    if (project === undefined || module === undefined) throw new Error("cannot read src/ast.ts");
    const { checker } = project;
    const kinds: Kind[] = [];
    for (const symbol of checker.getExportsOfModule(module)) {
      const section = ({ Expr: "expr", Cond: "cond" } as const)[symbol.name];
      if (section === undefined) continue;
      const union = checker.getDeclaredTypeOfSymbol(symbol);
      if (!union.isUnionType()) throw new Error(`${symbol.name} is not a union`);
      for (const member of union.getTypes()) {
        let kind = "";
        const slots: Slot[] = [];
        for (const property of member.getProperties()) {
          const type = checker.getTypeOfSymbol(property);
          if (property.name === "kind") {
            if (!type.isStringLiteralType()) throw new Error("a node without a kind of its own");
            kind = type.value;
          } else if (property.name !== "loc") {
            const optional = (property.flags & SymbolFlags.Optional) !== 0;
            slots.push(slotOf(checker, property.name, optional, type));
          }
        }
        kinds.push({ kind, section, slots });
      }
    }
    return kinds.sort((a, b) => a.section.localeCompare(b.section) || (a.kind < b.kind ? -1 : 1));
  } finally {
    api.close();
  }
}
