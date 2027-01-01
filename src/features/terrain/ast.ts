import type { Expr } from "../../ast.js";

/** What this feature adds to the AST (registered in ../nodes.ts). */
export interface Nodes {
  event: never;
  expr:
    | { kind: "surfaceY"; x: Expr; z: Expr; world?: Expr }
    // The no-leaves height: a distinct kind so that kind-based engine-only
    // detection does not drag the portable surfaceY with it (Skript 2.17.1
    // has no expression for it; probed).
    | { kind: "surfaceYNoLeaves"; x: Expr; z: Expr; world?: Expr }
    | { kind: "biomeOf"; target: Expr };
  cond: never;
  stmt: never;
  top: never;
}
