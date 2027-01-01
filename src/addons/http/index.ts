import type {
  Cond,
  EventBody,
  Expr,
  MaybeNumExpr,
  MaybeTextExpr,
  NumExpr,
  Stmt,
  TextExpr,
  TopLevel,
} from "../../index.js";
// The engine still has these in its own namespace, so they are defined as its builtins.
// oxlint-disable-next-line no-restricted-imports
import { defineBuiltins } from "../../extension.js";

/** The context of an onHttpResponse handler: the status is absent when no response arrived, the body on downloads, the error on success, the saved path on fetches. */
export interface HttpResponseCtx {
  httpId(): TextExpr;
  httpStatus(): MaybeNumExpr;
  httpBody(): MaybeTextExpr;
  httpError(): MaybeTextExpr;
  httpSavedPath(): MaybeTextExpr;
}

const httpResponseCtx: HttpResponseCtx = {
  httpId: () => httpId(),
  httpStatus: () => httpStatus() as Expr as MaybeNumExpr,
  httpBody: () => httpBody() as Expr as MaybeTextExpr,
  httpError: () => httpError() as Expr as MaybeTextExpr,
  httpSavedPath: () => httpSavedPath() as Expr as MaybeTextExpr,
};

// ---------------------------------------------------------------------------
// Engine builtins (external connectors, phase 26)
//
// HTTP requests are asynchronous: httpFetch/httpDownload only start a
// request under a caller-chosen literal id and return immediately. The
// result arrives later in an onHttpResponse event, whose httpId(),
// httpStatus(), httpBody(), httpError(), httpSavedPath(), and httpOk()
// values describe that one response. env() reads an environment variable
// of the JVM process; the JVM inherits its environment at launch and it
// never changes afterwards, so changing a variable requires a server
// restart. An unset variable yields no value.
// ---------------------------------------------------------------------------

function requireTimeoutSeconds(opts?: { timeoutSeconds?: number }): number | undefined {
  const value = opts?.timeoutSeconds;
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== "number" || !Number.isFinite(value) || value < 1 || value > 120) {
    throw new RangeError("timeoutSeconds must be a number between 1 and 120");
  }
  return value;
}

function requireHttpId(id: string): string {
  if (typeof id !== "string" || id.trim() === "") {
    throw new RangeError("http id must be a non-empty string");
  }
  return id;
}

// HTTP and env() are builtin extension constructs (namespace
// "skript-ts", see docs/extensions.md). The response payload rides
// on the httpResponse event as event values.
const connectors = defineBuiltins({
  statements: {
    httpFetch: { args: { id: "textLiteral", url: "text", timeoutSeconds: "numberLiteral?" } },
    httpDownload: {
      args: { id: "textLiteral", url: "text", path: "text", timeoutSeconds: "numberLiteral?" },
    },
  },
  expressions: {
    httpId: { args: {}, returns: "text" },
    httpStatus: { args: {}, returns: "number" },
    httpBody: { args: {}, returns: "text" },
    httpError: { args: {}, returns: "text" },
    httpSavedPath: { args: {}, returns: "text" },
    env: { args: { name: "text" }, returns: "text" },
  },
  conditions: {
    httpOk: { args: {} },
  },
  events: {
    httpResponse: { args: {}, context: httpResponseCtx },
  },
});

/** Construct an http-fetch statement that starts an asynchronous text fetch (engine builtin). */
export function httpFetch(id: string, url: TextExpr, opts?: { timeoutSeconds?: number }): Stmt {
  const timeout = requireTimeoutSeconds(opts);
  return connectors.httpFetch({
    id: requireHttpId(id),
    url,
    ...(timeout !== undefined ? { timeoutSeconds: timeout } : {}),
  });
}

/** Construct an http-download statement that starts an asynchronous file download (engine builtin). */
export function httpDownload(
  id: string,
  url: TextExpr,
  path: TextExpr,
  opts?: { timeoutSeconds?: number },
): Stmt {
  const timeout = requireTimeoutSeconds(opts);
  return connectors.httpDownload({
    id: requireHttpId(id),
    url,
    path,
    ...(timeout !== undefined ? { timeoutSeconds: timeout } : {}),
  });
}

/** Construct an on-http-response event (engine builtin). */
export function onHttpResponse(body: readonly Stmt[]): TopLevel;

export function onHttpResponse(body: (ctx: HttpResponseCtx) => readonly Stmt[]): TopLevel;

export function onHttpResponse(body: EventBody<HttpResponseCtx>): TopLevel {
  return connectors.onHttpResponse(body);
}

/** Construct an http-id expression: the request id, inside httpResponse events. */
export function httpId(): TextExpr {
  return connectors.httpId();
}

/** Construct an http-status expression: the numeric status, no value when there was no response. */
export function httpStatus(): NumExpr {
  return connectors.httpStatus();
}

/** Construct an http-body expression: the fetched text body (fetch only). */
export function httpBody(): TextExpr {
  return connectors.httpBody();
}

/** Construct an http-error expression: the error kind text, no value on success. */
export function httpError(): TextExpr {
  return connectors.httpError();
}

/** Construct an http-saved-path expression: the saved file path (download only). */
export function httpSavedPath(): TextExpr {
  return connectors.httpSavedPath();
}

/** Construct an http-ok condition (engine builtin): a response arrived and was not an error. */
export function httpOk(): Cond {
  return connectors.httpOk();
}

/** Construct an env expression: a JVM-start environment variable; changing it requires a server restart, and an unset variable yields no value. */
export function env(name: TextExpr): TextExpr {
  return connectors.env({ name });
}
