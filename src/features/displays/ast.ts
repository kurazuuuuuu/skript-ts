import type { Expr, SourceLoc } from "../../ast.js";

/** Which way a display turns to the viewer: not at all, around one axis, or fully. */
export type DisplayBillboard = "fixed" | "vertical" | "horizontal" | "center";

/** Where the lines of a text display start. */
export type DisplayTextAlign = "left" | "center" | "right";

/** The model position an item display shows its item in. */
export type ItemDisplayTransform =
  | "none"
  | "ground"
  | "fixed"
  | "gui"
  | "head"
  | "first person left hand"
  | "first person right hand"
  | "third person left hand"
  | "third person right hand";

/**
 * One property written to a display. The properties of a statement are
 * applied in list order, in both runtimes; the builder decides the order.
 */
export type DisplayProp =
  | { prop: "text"; value: Expr }
  // A block state in Minecraft's form: "minecraft:oak_stairs[facing=east]".
  | { prop: "block"; value: string }
  | { prop: "item"; value: Expr }
  | { prop: "billboard"; value: DisplayBillboard }
  | { prop: "yaw" | "pitch"; value: Expr }
  // Ticks before the client starts to interpolate. Every write starts a
  // new interpolation, also when the value is the same as before.
  | { prop: "interpolationDelay"; value: Expr }
  | { prop: "interpolationDuration"; value: Expr }
  | { prop: "teleportDuration"; value: Expr }
  // Without y and z, x is used for all three axes.
  | { prop: "scale" | "translation"; x: Expr; y?: Expr; z?: Expr }
  // The axis has length 1: Skript's axisAngle() does not normalize it.
  | {
      prop: "leftRotation" | "rightRotation";
      degrees: Expr;
      axis: readonly [number, number, number];
    }
  // null removes the override: the display is lit by the world again.
  | { prop: "brightness"; value: { block: Expr; sky: Expr } | null }
  | { prop: "viewRange" | "shadowRadius" | "shadowStrength"; value: Expr }
  | { prop: "background"; red: number; green: number; blue: number; alpha: number }
  | { prop: "opacity" | "lineWidth"; value: Expr }
  | { prop: "textShadow" | "seeThrough" | "persistent" | "glowing"; value: boolean }
  // null removes the override: the outline has its team's color again.
  | { prop: "glowColor"; value: { red: number; green: number; blue: number } | null }
  | { prop: "align"; value: DisplayTextAlign }
  | { prop: "itemTransform"; value: ItemDisplayTransform }
  | { prop: "tag"; value: Expr };

export type DisplaysExpr =
  // The displays carrying a scoreboard tag, in the chunks that are
  // loaded: every one, or the first one found.
  | { kind: "displaysTagged"; tag: Expr }
  | { kind: "displayTagged"; tag: Expr }
  | { kind: "textOfDisplay"; target: Expr };

export type DisplaysCond = { kind: "chunkLoaded"; location: Expr };

export type DisplaysStmt =
  | {
      kind: "spawnDisplay";
      display: "text" | "block" | "item";
      at: Expr;
      props: readonly DisplayProp[];
      loc?: SourceLoc;
    }
  // Each of these leaves anything that is not a display alone.
  | { kind: "setDisplay"; target: Expr; props: readonly DisplayProp[]; loc?: SourceLoc }
  | { kind: "removeDisplay"; target: Expr; loc?: SourceLoc }
  | { kind: "mountDisplay"; target: Expr; vehicle: Expr; loc?: SourceLoc }
  | { kind: "dismountDisplay"; target: Expr; loc?: SourceLoc };

/** What this feature adds to the AST (registered in ../nodes.ts). */
export interface Nodes {
  event: never;
  expr: DisplaysExpr;
  cond: DisplaysCond;
  stmt: DisplaysStmt;
  top: never;
}
