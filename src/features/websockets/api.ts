import type {
  LocationExpr,
  LocationExprInput,
  NumArg,
  NumExpr,
  Stmt,
  TextExpr,
  TopLevel,
  WorldExprInput,
} from "../../ast.js";
import type { EventBody } from "../../builder.js";
import { bodyOf, toNumExpr } from "../../builder.js";
import { defineBuiltins } from "../../extension.js";

/** The context of the websocket open / close events. */
export interface WsCtx {
  wsId(): TextExpr;
}

/** The context of an onWsMessage handler. */
export interface WsMessageCtx extends WsCtx {
  wsMessage(): TextExpr;
}

const wsCtx: WsCtx = { wsId: () => wsId() };

const wsMessageCtx: WsMessageCtx = { wsId: () => wsId(), wsMessage: () => wsMessage() };

// ---------------------------------------------------------------------------
// Engine builtins (MundoSK slice, phase 6): WebSocket client
// connections and world borders
//
// These are builtin extension constructs (namespace "skript-ts", see
// docs/extensions.md): the engine registers their handlers itself,
// and they have no .sk form, so a script using any of them is
// engine-only.
// ---------------------------------------------------------------------------

function requireWsId(id: string): string {
  if (typeof id !== "string" || id.trim() === "") {
    throw new RangeError("websocket id must be a non-empty string");
  }
  return id;
}

const mundo = defineBuiltins({
  statements: {
    wsConnect: { args: { id: "textLiteral", url: "text" } },
    wsSend: { args: { id: "textLiteral", message: "text" } },
    wsDisconnect: { args: { id: "textLiteral" } },
    setBorderSize: { args: { world: "world", size: "number" } },
    setBorderCenter: { args: { world: "world", center: "location" } },
  },
  expressions: {
    // The received text is "wsText": construct names are unique per
    // namespace, and "wsMessage" is the event.
    wsText: { args: {}, returns: "text" },
    wsId: { args: {}, returns: "text" },
    borderSize: { args: { world: "world" }, returns: "number" },
    borderCenter: { args: { world: "world" }, returns: "location" },
  },
  events: {
    wsOpen: { args: {} },
    wsMessage: { args: {} },
    wsClose: { args: {} },
  },
});

/** Construct a websocket-connect statement (engine builtin). */
export function wsConnect(id: string, url: TextExpr): Stmt {
  return mundo.wsConnect({ id: requireWsId(id), url });
}

/** Construct a websocket-send statement (engine builtin). */
export function wsSend(id: string, message: TextExpr): Stmt {
  return mundo.wsSend({ id: requireWsId(id), message });
}

/** Construct a websocket-disconnect statement (engine builtin). */
export function wsDisconnect(id: string): Stmt {
  return mundo.wsDisconnect({ id: requireWsId(id) });
}

/** Construct an on-websocket-open event (engine builtin). */
export function onWsOpen(body: readonly Stmt[]): TopLevel;

export function onWsOpen(body: (ctx: WsCtx) => readonly Stmt[]): TopLevel;

export function onWsOpen(body: EventBody<WsCtx>): TopLevel {
  return mundo.onWsOpen(bodyOf(body, wsCtx));
}

/** Construct an on-websocket-message event (engine builtin). */
export function onWsMessage(body: readonly Stmt[]): TopLevel;

export function onWsMessage(body: (ctx: WsMessageCtx) => readonly Stmt[]): TopLevel;

export function onWsMessage(body: EventBody<WsMessageCtx>): TopLevel {
  return mundo.onWsMessage(bodyOf(body, wsMessageCtx));
}

/** Construct an on-websocket-close event (engine builtin). */
export function onWsClose(body: readonly Stmt[]): TopLevel;

export function onWsClose(body: (ctx: WsCtx) => readonly Stmt[]): TopLevel;

export function onWsClose(body: EventBody<WsCtx>): TopLevel {
  return mundo.onWsClose(bodyOf(body, wsCtx));
}

/** Construct a websocket-message expression: the text received, inside wsMessage events. */
export function wsMessage(): TextExpr {
  return mundo.wsText();
}

/** Construct a websocket-id expression: the connection id, inside websocket events. */
export function wsId(): TextExpr {
  return mundo.wsId();
}

// worldOf moved to the core language in phase 18 — see the
// phase-18 section at the end of this file.

/** Construct a border-size expression (engine builtin): the current size of a world's border. */
export function borderSize(world: WorldExprInput): NumExpr {
  return mundo.borderSize({ world });
}

/** Construct a border-center expression (engine builtin): the center location of a world's border. */
export function borderCenter(world: WorldExprInput): LocationExpr {
  return mundo.borderCenter({ world });
}

/** Construct a set-border-size statement (engine builtin). */
export function setBorderSize(world: WorldExprInput, size: NumArg): Stmt {
  return mundo.setBorderSize({ world, size: toNumExpr(size) });
}

/** Construct a set-border-center statement (engine builtin). */
export function setBorderCenter(world: WorldExprInput, center: LocationExprInput): Stmt {
  return mundo.setBorderCenter({ world, center });
}
