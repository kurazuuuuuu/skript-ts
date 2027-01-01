import type {
  BoolExpr,
  Expr,
  ItemExpr,
  ItemExprInput,
  NumExpr,
  PlayerExpr,
  PlayerExprInput,
  Stmt,
  TextExpr,
  TopLevel,
} from "../../ast.js";
import type { EventBody } from "../../builder.js";
import { bodyOf, withLoc } from "../../builder.js";
import { player, str } from "../values/api.js";
import type { FontCharDef, FontSpaceDef, ItemDef } from "../../resourcepack.js";

/** The context of an onResourcePackStatus handler. */
export interface ResourcePackStatusCtx {
  player(): PlayerExpr;
  resourcePackStatus(): TextExpr;
}

const resourcePackStatusCtx: ResourcePackStatusCtx = {
  player: () => player(),
  resourcePackStatus: () => resourcePackStatus(),
};

// ---------------------------------------------------------------------------
// Resource pack custom items (RP-2)
//
// customItem(ref) references an item defined by the project's
// resource pack (defineItem). The reference is by id as written
// (a bare path resolves against the pack namespace) or by passing
// the ItemDef itself. The node is UNRESOLVED at script-build time;
// the project build resolves it against the pack — filling the
// resolved item id (the item_model component), the base item, the
// registry CustomModelData number and the defined display name —
// before emit/IR. Using it in a project with no matching pack item
// is a build error. Compose with the phase-17 suffixes and give:
// withAmount(customItem("gem"), num(3)), giveItem(player, ...).
// itemModelOf / customModelDataOf read the components back off any
// item value: no value when no item model is set, 0 when no custom
// model data is set (the probed Skript 2.17.1 forms).
// ---------------------------------------------------------------------------

/**
 * Reference a custom item from the project's resource pack.
 *
 * The node is UNRESOLVED at script-build time. The project build resolves
 * `ref` against the project's resource pack, filling `id`, `baseItem`,
 * `customModelData`, and `displayName`, before Skript emit/IR.
 */
export function customItem(ref: string | ItemDef): ItemExpr {
  let value: string;
  if (typeof ref === "string") {
    if (ref.length === 0) {
      throw new RangeError("customItem: ref must be a non-empty string");
    }
    value = ref;
  } else {
    if (ref.kind !== "item") {
      throw new RangeError('customItem: ItemDef must have kind "item"');
    }
    value = ref.id;
  }
  return { kind: "customItem", ref: value } as ItemExpr;
}

/**
 * Reference a font character from the project's resource pack
 * (RP-4): the character a `defineFontChar` definition binds its
 * texture to, as a text expression for composing into messages
 * with fmt(), GUI titles and other text positions. A
 * `FontSpaceDef` (a blank character that only moves the cursor) is
 * accepted too — once resolved, a space is a font character like
 * any other, so there is one accessor for both.
 *
 * The node is UNRESOLVED at script-build time, like customItem.
 * The project build resolves `ref` against the project's pack —
 * an explicit char, or the private-use char auto-allocated from
 * `fontchar-registry.json` — and replaces the node with a string
 * literal before Skript emit/IR. Using it in a project with no
 * matching pack font char is a build error.
 */
export function fontCharOf(ref: string | FontCharDef | FontSpaceDef): TextExpr {
  let value: string;
  if (typeof ref === "string") {
    if (ref.length === 0) {
      throw new RangeError("fontCharOf: ref must be a non-empty string");
    }
    value = ref;
  } else {
    if (ref.kind !== "fontChar" && ref.kind !== "fontSpace") {
      throw new RangeError('fontCharOf: def must have kind "fontChar" or "fontSpace"');
    }
    value = ref.id;
  }
  return { kind: "fontCharOf", ref: value } as unknown as TextExpr;
}

/** Construct an item-model-of expression: the item's `item_model` component id (no value when unset). */
export function itemModelOf(target: ItemExprInput): TextExpr {
  return { kind: "itemModelOf", target } as TextExpr;
}

/** Construct a custom-model-data-of expression: the item's first CustomModelData float as a number (0 when unset). */
export function customModelDataOf(target: ItemExprInput): NumExpr {
  return { kind: "customModelDataOf", target } as NumExpr;
}

// ---------------------------------------------------------------------------
// Engine builtins (Cloudflare R2, CF-3 + resource packs, RP-3)
//
// R2 operations are asynchronous like D1: a cfR2* statement starts
// one S3-compatible operation against the bucket named in the call
// under a caller-chosen literal id and a named handle, and returns
// immediately. The handle resolves from SKRIPTTS_CF_<H>_ACCOUNT_ID,
// SKRIPTTS_CF_<H>_R2_ACCESS_KEY_ID and
// SKRIPTTS_CF_<H>_R2_SECRET_ACCESS_KEY (plus the optional stub-only
// SKRIPTTS_CF_<H>_R2_ENDPOINT override, which switches the client
// to path-style addressing and logs a warning). File paths are
// relative to plugins/skript-ts/; absolute paths and ".." escapes
// complete with error kind "policy". Every operation is counted
// by a persistent monthly quota counter in the engine
// (plugins/skript-ts/cf-r2-usage.json; Put/Delete/List are Class A,
// Get/Head/presign are Class B): an operation that would exceed
// the configured limit never leaves the server and completes with
// error kind "quota". Completions arrive as cfResponse events;
// cfR2Head completions carry cfR2Size(), cfR2Presign completions
// carry cfSignedUrl(), and cfR2List stores its keys in the store
// variable (<var>::1..<n>, the variable itself holding the count).
//
// Resource-pack distribution (RP-3) is engine-only because a
// presigned URL has no Skript equivalent: packSha1()/packRequired()
// read the manifests deployed to plugins/skript-ts/packs/,
// sendResourcePack offers a pack through Paper's Adventure API,
// and onResourcePackStatus reports the client's answer.
// ---------------------------------------------------------------------------

function requirePackNamespace(namespace: string): string {
  if (typeof namespace !== "string" || namespace.trim() === "") {
    throw new RangeError("pack namespace must be a non-empty string");
  }
  return namespace;
}

/** Construct a pack-sha1 expression: the deployed pack manifest's SHA-1, no value when absent. */
export function packSha1(namespace: string): TextExpr {
  return { kind: "packSha1", namespace: requirePackNamespace(namespace) } as TextExpr;
}

/** Construct a pack-required expression: the deployed pack manifest's required flag, false when absent. */
export function packRequired(namespace: string): BoolExpr {
  return { kind: "packRequired", namespace: requirePackNamespace(namespace) } as BoolExpr;
}

const SHA1_HEX = /^[0-9a-fA-F]{40}$/;

function requirePackSha1(sha1: string | Expr): TextExpr {
  if (typeof sha1 === "string") {
    if (!SHA1_HEX.test(sha1)) {
      throw new RangeError("sendResourcePack sha1 must be 40 hexadecimal characters");
    }
    return str(sha1);
  }
  if (sha1.kind === "string" && !SHA1_HEX.test(sha1.value)) {
    throw new RangeError("sendResourcePack sha1 must be 40 hexadecimal characters");
  }
  return sha1 as TextExpr;
}

/** Construct a send-resource-pack statement: offer a resource pack to a player (engine builtin). */
export function sendResourcePack(
  target: PlayerExprInput,
  url: Expr,
  sha1: string | Expr,
  opts?: { required?: boolean | Expr; prompt?: string | Expr },
): Stmt {
  return withLoc({
    kind: "sendResourcePack",
    target,
    url,
    sha1: requirePackSha1(sha1),
    ...(typeof opts?.required === "boolean" ? { required: opts.required } : {}),
    ...(opts?.required !== undefined && typeof opts.required !== "boolean"
      ? { requiredExpr: opts.required }
      : {}),
    ...(opts?.prompt !== undefined
      ? { prompt: typeof opts.prompt === "string" ? str(opts.prompt) : opts.prompt }
      : {}),
  });
}

/** Construct an on-resource-pack-status event (engine builtin). */
export function onResourcePackStatus(body: readonly Stmt[]): TopLevel;

export function onResourcePackStatus(
  body: (ctx: ResourcePackStatusCtx) => readonly Stmt[],
): TopLevel;

export function onResourcePackStatus(body: EventBody<ResourcePackStatusCtx>): TopLevel {
  return withLoc({
    kind: "event",
    event: "resourcePackStatus",
    body: bodyOf(body, resourcePackStatusCtx),
  });
}

/** Construct a resource-pack-status expression: the status text inside resourcePackStatus events. */
export function resourcePackStatus(): TextExpr {
  return { kind: "resourcePackStatus" } as TextExpr;
}
