import type { EventBody, Stmt, TextExpr, TopLevel } from "../../index.js";
// The engine still has these in its own namespace, so they are defined as its builtins.
// oxlint-disable-next-line no-restricted-imports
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
// connections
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
  },
  expressions: {
    // The received text is "wsText": construct names are unique per
    // namespace, and "wsMessage" is the event.
    wsText: { args: {}, returns: "text" },
    wsId: { args: {}, returns: "text" },
  },
  events: {
    wsOpen: { args: {}, context: wsCtx },
    wsMessage: { args: {}, context: wsMessageCtx },
    wsClose: { args: {}, context: wsCtx },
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
  return mundo.onWsOpen(body);
}

/** Construct an on-websocket-message event (engine builtin). */
export function onWsMessage(body: readonly Stmt[]): TopLevel;

export function onWsMessage(body: (ctx: WsMessageCtx) => readonly Stmt[]): TopLevel;

export function onWsMessage(body: EventBody<WsMessageCtx>): TopLevel {
  return mundo.onWsMessage(body);
}

/** Construct an on-websocket-close event (engine builtin). */
export function onWsClose(body: readonly Stmt[]): TopLevel;

export function onWsClose(body: (ctx: WsCtx) => readonly Stmt[]): TopLevel;

export function onWsClose(body: EventBody<WsCtx>): TopLevel {
  return mundo.onWsClose(body);
}

/** Construct a websocket-message expression: the text received, inside wsMessage events. */
export function wsMessage(): TextExpr {
  return mundo.wsText();
}

/** Construct a websocket-id expression: the connection id, inside websocket events. */
export function wsId(): TextExpr {
  return mundo.wsId();
}
