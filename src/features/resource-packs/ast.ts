import type { Expr, SourceLoc, TextExpr } from "../../ast.js";

export type ResourcePacksEvent = "resourcePackStatus";

export type ResourcePacksExpr =
  // Engine-builtin expressions (resource packs, RP-3): values read
  // from the manifests the engine indexed under
  // plugins/skript-ts/packs/. packSha1 has no value when the pack
  // is absent; packRequired is false then. The namespace is a
  // builder-level literal, like a timer or GUI id.
  | { kind: "packSha1"; namespace: string }
  | { kind: "packRequired"; namespace: string }
  // Engine-builtin expression (resource packs, RP-3): the status
  // text inside a resourcePackStatus event ("accepted",
  // "downloaded", "successfully_loaded", "declined",
  // "failed_download", or a future status lowercased).
  | { kind: "resourcePackStatus" }
  // Resource pack custom items (RP-2). customItem starts
  // UNRESOLVED: only `ref` (the pack item's id as written, or the
  // ItemDef's id) is set by the builder. The project build resolves
  // it against the project's pack (src/resolve.ts) and fills `id`
  // (the resolved item id = the item_model component value),
  // `baseItem`, `customModelData` (the registry number) and
  // `displayName` before emit/IR; emit and the engine refuse an
  // unresolved node. itemModelOf / customModelDataOf read the two
  // components back off any item value (no value / 0 when unset,
  // matching the probed Skript 2.17.1 forms).
  | {
      kind: "customItem";
      ref: string;
      id?: string;
      baseItem?: string;
      customModelData?: number;
      displayName?: string;
    }
  // Resource pack font chars (RP-4). fontCharOf starts
  // UNRESOLVED, like customItem: only `ref` (the pack font
  // char's id as written, or the FontCharDef's id) is set by
  // the builder. The project build resolves it against the
  // project's pack (src/resolve.ts) and replaces the node with
  // a string literal carrying the resolved character (explicit,
  // or auto-allocated from the font-char registry); emit and
  // the engine refuse an unresolved node.
  | { kind: "fontCharOf"; ref: string }
  | { kind: "itemModelOf"; target: Expr }
  | { kind: "customModelDataOf"; target: Expr };

export type ResourcePacksStmt =
  // Engine-builtin statement (resource packs, RP-3): offer one
  // resource pack to a player through Paper's Adventure API. The
  // sha1 is a text expression (packSha1(...) in practice); a
  // literal is validated as 40 hex digits at build time, and the
  // engine re-validates at runtime and refuses to send otherwise.
  | {
      kind: "sendResourcePack";
      target: Expr;
      // An expression rather than a TextExpr: the URL normally
      // comes from cfSignedUrl(), an engine expression of its own
      // kind; the engine renders it through the general text path.
      url: Expr;
      sha1: TextExpr;
      required?: boolean;
      requiredExpr?: Expr;
      // An expression rather than a TextExpr (feedback H3): the
      // prompt accepts the same general text expressions other
      // text positions accept (colored(...), variables, calls),
      // and the engine renders it through the general text path.
      prompt?: Expr;
      loc?: SourceLoc;
    };

/** What this feature adds to the AST (registered in ../nodes.ts). */
export interface Nodes {
  event: ResourcePacksEvent;
  expr: ResourcePacksExpr;
  cond: never;
  stmt: ResourcePacksStmt;
  top: never;
}
