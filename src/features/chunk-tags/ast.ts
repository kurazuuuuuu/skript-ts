import type { Expr, SourceLoc } from "../../ast.js";

export type ChunkTagsExpr =
  // Chunk tags (ext-console U2): ENGINE-ONLY, mirroring itemTag.
  // chunkTag reads the tag stored under `key` in the
  // PersistentDataContainer of the chunk that contains the
  // target (a location or a block; an entity target resolves via
  // its location): a text, number or boolean value, or no value
  // when the tag is missing, the target is not location-like, or
  // the chunk is not loaded (reading never force-loads a chunk).
  { kind: "chunkTag"; target: Expr; key: string };

export type ChunkTagsCond =
  // Chunk tags (ext-console U2): ENGINE-ONLY leaf condition —
  // the chunk containing the target carries a tag under `key`.
  // False for a missing tag, a non-location target, and an
  // unloaded chunk.
  { kind: "hasChunkTag"; target: Expr; key: string };

export type ChunkTagsStmt =
  // Chunk tags (ext-console U2): ENGINE-ONLY statements mirroring
  // setItemTag — write / delete a tag in the PersistentData-
  // Container of the chunk containing the target (location or
  // block). The value's runtime type decides the stored PDC
  // type: text -> STRING, number -> DOUBLE, boolean -> BYTE
  // (1/0); any other value is a no-op, as is an unloaded chunk.
  | { kind: "setChunkTag"; target: Expr; key: string; value: Expr; loc?: SourceLoc }
  | { kind: "deleteChunkTag"; target: Expr; key: string; loc?: SourceLoc };

/** What this feature adds to the AST (registered in ../nodes.ts). */
export interface Nodes {
  event: never;
  expr: ChunkTagsExpr;
  cond: ChunkTagsCond;
  stmt: ChunkTagsStmt;
  top: never;
}
