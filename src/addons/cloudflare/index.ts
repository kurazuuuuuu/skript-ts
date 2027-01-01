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
  VariableExpr,
} from "../../index.js";
// The engine still has these in its own namespace, so they are defined as its builtins.
// oxlint-disable-next-line no-restricted-imports
import { defineBuiltins } from "../../extension.js";

/** The context of an onCfResponse handler: the error is absent on success, the signed URL only on presign completions, the size only on head completions. */
export interface CfResponseCtx {
  cfId(): TextExpr;
  cfError(): MaybeTextExpr;
  cfSignedUrl(): MaybeTextExpr;
  cfR2Size(): MaybeNumExpr;
}

const cfResponseCtx: CfResponseCtx = {
  cfId: () => cfId(),
  cfError: () => cfError() as Expr as MaybeTextExpr,
  cfSignedUrl: () => cfSignedUrl() as Expr as MaybeTextExpr,
  cfR2Size: () => cfR2Size() as Expr as MaybeNumExpr,
};

// ---------------------------------------------------------------------------
// Engine builtins (Cloudflare, M4 CF-1)
//
// Cloudflare operations are asynchronous like HTTP: cfD1Query starts
// one D1 statement under a caller-chosen literal id against a named
// handle and returns immediately. The handle is resolved by the
// engine from environment variables (SKRIPTTS_CF_*), so credentials
// never appear in scripts or IR; a handle that cannot be resolved
// completes with error kind "policy". The SQL is a text expression
// whose literal parts are the author's SQL and whose expression
// parts become bound ? parameters, never inlined (the dbExecute
// rule). The optional store variable receives the result rows as
// <var>::<column>::<row> entries with the variable itself set to
// the row count, or the affected-row count for statements without
// a result set (the dbExecute mapping). Completion arrives as a
// cfResponse event read through cfId(), cfError(), and cfOk().
// D1 over REST has no session consistency: a read right after a
// write can observe older data on the real service.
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

function requireCfId(id: string): string {
  if (typeof id !== "string" || id.trim() === "") {
    throw new RangeError("cf id must be a non-empty string");
  }
  return id;
}

function requireCfHandle(handle: string): string {
  if (typeof handle !== "string" || handle.trim() === "") {
    throw new RangeError("cf handle must be a non-empty string");
  }
  return handle;
}

// The Cloudflare D1 and R2 operations are builtin extension
// constructs (namespace "skript-ts", see docs/extensions.md). The
// D1 sql is a template slot and the stores are variable slots; the
// completion payload rides on the cfResponse event as event values.
const cloudflare = defineBuiltins({
  statements: {
    cfD1Query: {
      args: {
        id: "textLiteral",
        handle: "textLiteral",
        sql: "template",
        store: "variable?",
        timeoutSeconds: "numberLiteral?",
      },
    },
    cfR2Put: {
      args: {
        id: "textLiteral",
        handle: "textLiteral",
        bucket: "text",
        key: "text",
        path: "text",
        timeoutSeconds: "numberLiteral?",
      },
    },
    cfR2Get: {
      args: {
        id: "textLiteral",
        handle: "textLiteral",
        bucket: "text",
        key: "text",
        path: "text",
        timeoutSeconds: "numberLiteral?",
      },
    },
    cfR2Head: {
      args: {
        id: "textLiteral",
        handle: "textLiteral",
        bucket: "text",
        key: "text",
        timeoutSeconds: "numberLiteral?",
      },
    },
    cfR2Delete: {
      args: {
        id: "textLiteral",
        handle: "textLiteral",
        bucket: "text",
        key: "text",
        timeoutSeconds: "numberLiteral?",
      },
    },
    cfR2List: {
      args: {
        id: "textLiteral",
        handle: "textLiteral",
        bucket: "text",
        prefix: "text?",
        store: "variable?",
        timeoutSeconds: "numberLiteral?",
      },
    },
    cfR2Presign: {
      args: {
        id: "textLiteral",
        handle: "textLiteral",
        bucket: "text",
        key: "text",
        ttlSeconds: "number",
      },
    },
  },
  expressions: {
    cfId: { args: {}, returns: "text" },
    cfError: { args: {}, returns: "text" },
    cfSignedUrl: { args: {}, returns: "text" },
    cfR2Size: { args: {}, returns: "number" },
  },
  conditions: {
    cfOk: { args: {} },
  },
  events: {
    cfResponse: { args: {}, context: cfResponseCtx },
  },
});

/** Construct a cf-d1-query statement that starts an asynchronous D1 query (engine builtin). */
export function cfD1Query(
  id: string,
  handle: string,
  sql: TextExpr,
  store?: VariableExpr,
  opts?: { timeoutSeconds?: number },
): Stmt {
  const timeout = requireTimeoutSeconds(opts);
  return cloudflare.cfD1Query({
    id: requireCfId(id),
    handle: requireCfHandle(handle),
    sql,
    ...(store !== undefined ? { store } : {}),
    ...(timeout !== undefined ? { timeoutSeconds: timeout } : {}),
  });
}

/** Construct an on-cf-response event (engine builtin). */
export function onCfResponse(body: readonly Stmt[]): TopLevel;

export function onCfResponse(body: (ctx: CfResponseCtx) => readonly Stmt[]): TopLevel;

export function onCfResponse(body: EventBody<CfResponseCtx>): TopLevel {
  return cloudflare.onCfResponse(body);
}

/** Construct a cf-id expression: the operation id, inside cfResponse events. */
export function cfId(): TextExpr {
  return cloudflare.cfId();
}

/** Construct a cf-error expression: the error kind text, no value on success. */
export function cfError(): TextExpr {
  return cloudflare.cfError();
}

/** Construct a cf-ok condition (engine builtin): the operation completed without an error. */
export function cfOk(): Cond {
  return cloudflare.cfOk();
}

function requirePresignTtl(ttlSeconds: number | Expr): Expr {
  if (typeof ttlSeconds === "number") {
    if (!Number.isFinite(ttlSeconds) || ttlSeconds < 60 || ttlSeconds > 604800) {
      throw new RangeError("cfR2Presign ttlSeconds must be a number between 60 and 604800");
    }
    return { kind: "number", value: ttlSeconds };
  }
  if (ttlSeconds.kind === "number") {
    const value = ttlSeconds.value;
    if (!Number.isFinite(value) || value < 60 || value > 604800) {
      throw new RangeError("cfR2Presign ttlSeconds must be a number between 60 and 604800");
    }
  }
  return ttlSeconds;
}

/** Construct a cf-r2-put statement: upload a server file to R2 (engine builtin). */
export function cfR2Put(
  id: string,
  handle: string,
  bucket: TextExpr,
  key: TextExpr,
  path: TextExpr,
  opts?: { timeoutSeconds?: number },
): Stmt {
  const timeout = requireTimeoutSeconds(opts);
  return cloudflare.cfR2Put({
    id: requireCfId(id),
    handle: requireCfHandle(handle),
    bucket,
    key,
    path,
    ...(timeout !== undefined ? { timeoutSeconds: timeout } : {}),
  });
}

/** Construct a cf-r2-get statement: download an R2 object to a server file (engine builtin). */
export function cfR2Get(
  id: string,
  handle: string,
  bucket: TextExpr,
  key: TextExpr,
  path: TextExpr,
  opts?: { timeoutSeconds?: number },
): Stmt {
  const timeout = requireTimeoutSeconds(opts);
  return cloudflare.cfR2Get({
    id: requireCfId(id),
    handle: requireCfHandle(handle),
    bucket,
    key,
    path,
    ...(timeout !== undefined ? { timeoutSeconds: timeout } : {}),
  });
}

/** Construct a cf-r2-head statement: read an R2 object's size into cfR2Size() (engine builtin). */
export function cfR2Head(
  id: string,
  handle: string,
  bucket: TextExpr,
  key: TextExpr,
  opts?: { timeoutSeconds?: number },
): Stmt {
  const timeout = requireTimeoutSeconds(opts);
  return cloudflare.cfR2Head({
    id: requireCfId(id),
    handle: requireCfHandle(handle),
    bucket,
    key,
    ...(timeout !== undefined ? { timeoutSeconds: timeout } : {}),
  });
}

/** Construct a cf-r2-delete statement: delete an R2 object (engine builtin). */
export function cfR2Delete(
  id: string,
  handle: string,
  bucket: TextExpr,
  key: TextExpr,
  opts?: { timeoutSeconds?: number },
): Stmt {
  const timeout = requireTimeoutSeconds(opts);
  return cloudflare.cfR2Delete({
    id: requireCfId(id),
    handle: requireCfHandle(handle),
    bucket,
    key,
    ...(timeout !== undefined ? { timeoutSeconds: timeout } : {}),
  });
}

/** Construct a cf-r2-list statement: list R2 keys under a prefix into a store variable (engine builtin). */
export function cfR2List(
  id: string,
  handle: string,
  bucket: TextExpr,
  prefix?: TextExpr,
  store?: VariableExpr,
  opts?: { timeoutSeconds?: number },
): Stmt {
  const timeout = requireTimeoutSeconds(opts);
  return cloudflare.cfR2List({
    id: requireCfId(id),
    handle: requireCfHandle(handle),
    bucket,
    ...(prefix !== undefined ? { prefix } : {}),
    ...(store !== undefined ? { store } : {}),
    ...(timeout !== undefined ? { timeoutSeconds: timeout } : {}),
  });
}

/** Construct a cf-r2-presign statement: sign a GET URL locally into cfSignedUrl() (engine builtin). */
export function cfR2Presign(
  id: string,
  handle: string,
  bucket: TextExpr,
  key: TextExpr,
  ttlSeconds: number | Expr,
): Stmt {
  return cloudflare.cfR2Presign({
    id: requireCfId(id),
    handle: requireCfHandle(handle),
    bucket,
    key,
    ttlSeconds: requirePresignTtl(ttlSeconds),
  });
}

/** Construct a cf-signed-url expression: the presigned GET URL of a cfR2Presign completion. */
export function cfSignedUrl(): TextExpr {
  return cloudflare.cfSignedUrl();
}

/** Construct a cf-r2-size expression: the object size in bytes of a cfR2Head completion. */
export function cfR2Size(): NumExpr {
  return cloudflare.cfR2Size();
}
