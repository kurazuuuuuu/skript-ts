import type { Expr, SourceLoc } from "../../ast.js";

/** A sound category: the client volume slider a sound belongs to. */
export type SoundCategoryName =
  | "master"
  | "music"
  | "record"
  | "weather"
  | "block"
  | "hostile"
  | "neutral"
  | "player"
  | "ambient"
  | "voice";

export type AudioStmt =
  | {
      kind: "playSound";
      name: string;
      at: Expr;
      volume?: Expr;
      pitch?: Expr;
      category?: SoundCategoryName;
      to?: Expr;
      loc?: SourceLoc;
    }
  | {
      kind: "stopSound";
      name?: string;
      target: Expr;
      category?: SoundCategoryName;
      loc?: SourceLoc;
    };

/** What this feature adds to the AST (registered in ../nodes.ts). */
export interface Nodes {
  event: never;
  expr: never;
  cond: never;
  stmt: AudioStmt;
  top: never;
}
