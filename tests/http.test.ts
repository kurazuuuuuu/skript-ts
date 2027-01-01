import { describe, expect, it } from "vitest";
import {
  command,
  emit,
  emitIr,
  isEngineOnlyScript,
  player,
  script,
  send,
  set,
  str,
  variable,
} from "../src/index.js";
import {
  env,
  httpBody,
  httpDownload,
  httpError,
  httpFetch,
  httpId,
  httpOk,
  httpSavedPath,
  httpStatus,
  onHttpResponse,
} from "../src/addons/http/index.js";
import { welcomeScript } from "../examples/welcome.js";

describe("http/env builtin slice (phase 26, engine-only)", () => {
  it("builds httpFetch and httpDownload IR with optional timeouts", () => {
    type FetchStmt = {
      kind: string;
      id: string;
      args: {
        id: string;
        url: { kind: string; value: string };
        path?: { kind: string; value: string };
        timeoutSeconds?: number;
      };
    };
    type FetchIr = { body: { body: FetchStmt[] }[] };

    const fetchPlainScript = script(
      command("fetch", null, [httpFetch("req1", str("https://example.com/data"))]),
    );
    const fetchPlain = JSON.parse(emitIr(fetchPlainScript)) as FetchIr;
    const fetchPlainStmt = fetchPlain.body[0]?.body[0];
    expect(fetchPlainStmt?.id).toBe("skript-ts-http:httpFetch");
    expect(fetchPlainStmt?.args.id).toBe("req1");
    expect(fetchPlainStmt?.args.url).toEqual({ kind: "string", value: "https://example.com/data" });
    expect(fetchPlainStmt?.args.timeoutSeconds).toBeUndefined();

    const fetchTimedScript = script(
      command("fetch", null, [
        httpFetch("req1", str("https://example.com/data"), { timeoutSeconds: 30 }),
      ]),
    );
    const fetchTimed = JSON.parse(emitIr(fetchTimedScript)) as FetchIr;
    const fetchTimedStmt = fetchTimed.body[0]?.body[0];
    expect(fetchTimedStmt?.id).toBe("skript-ts-http:httpFetch");
    expect(fetchTimedStmt?.args.id).toBe("req1");
    expect(fetchTimedStmt?.args.url).toEqual({ kind: "string", value: "https://example.com/data" });
    expect(fetchTimedStmt?.args.timeoutSeconds).toBe(30);

    type DownloadIr = FetchIr;

    const downloadPlainScript = script(
      command("download", null, [
        httpDownload("dl1", str("https://example.com/f.zip"), str("downloads/f.zip")),
      ]),
    );
    const downloadPlain = JSON.parse(emitIr(downloadPlainScript)) as DownloadIr;
    const downloadPlainStmt = downloadPlain.body[0]?.body[0];
    expect(downloadPlainStmt?.id).toBe("skript-ts-http:httpDownload");
    expect(downloadPlainStmt?.args.id).toBe("dl1");
    expect(downloadPlainStmt?.args.url).toEqual({
      kind: "string",
      value: "https://example.com/f.zip",
    });
    expect(downloadPlainStmt?.args.path).toEqual({ kind: "string", value: "downloads/f.zip" });
    expect(downloadPlainStmt?.args.timeoutSeconds).toBeUndefined();

    const downloadTimedScript = script(
      command("download", null, [
        httpDownload("dl1", str("https://example.com/f.zip"), str("downloads/f.zip"), {
          timeoutSeconds: 5,
        }),
      ]),
    );
    const downloadTimed = JSON.parse(emitIr(downloadTimedScript)) as DownloadIr;
    const downloadTimedStmt = downloadTimed.body[0]?.body[0];
    expect(downloadTimedStmt?.id).toBe("skript-ts-http:httpDownload");
    expect(downloadTimedStmt?.args.id).toBe("dl1");
    expect(downloadTimedStmt?.args.url).toEqual({
      kind: "string",
      value: "https://example.com/f.zip",
    });
    expect(downloadTimedStmt?.args.path).toEqual({ kind: "string", value: "downloads/f.zip" });
    expect(downloadTimedStmt?.args.timeoutSeconds).toBe(5);
  });

  it("builds http response events and http/env expressions", () => {
    const eventScript = script(onHttpResponse([send(player(), httpBody())]));
    const eventIr = JSON.parse(emitIr(eventScript)) as {
      body: {
        kind: string;
        id?: string;
        body?: { kind: string; message?: { kind: string; id?: string } }[];
      }[];
    };
    const eventTop = eventIr.body[0];
    expect(eventTop).toMatchObject({ kind: "extEvent", id: "skript-ts-http:httpResponse" });
    const sendStmt = eventTop?.body?.[0];
    expect(sendStmt?.kind).toBe("send");
    expect(sendStmt?.message?.id).toBe("skript-ts-http:httpBody");

    const envScript = script(command("env", null, [set(variable("tok"), env(str("MY_TOKEN")))]));
    const envIr = JSON.parse(emitIr(envScript)) as {
      body: {
        body?: {
          kind: string;
          value?: { kind: string; id?: string; args?: { name?: { kind: string; value: string } } };
        }[];
      }[];
    };
    const setStmt = envIr.body[0]?.body?.[0];
    expect(setStmt?.kind).toBe("setVar");
    expect(setStmt?.value?.id).toBe("skript-ts-http:env");
    expect(setStmt?.value?.args?.name).toEqual({ kind: "string", value: "MY_TOKEN" });

    const idOf = (e: { kind: string }): string | undefined => (e as { id?: string }).id;
    expect(idOf(httpId())).toBe("skript-ts-http:httpId");
    expect(idOf(httpStatus())).toBe("skript-ts-http:httpStatus");
    expect(idOf(httpBody())).toBe("skript-ts-http:httpBody");
    expect(idOf(httpError())).toBe("skript-ts-http:httpError");
    expect(idOf(httpSavedPath())).toBe("skript-ts-http:httpSavedPath");
    expect(idOf(httpOk())).toBe("skript-ts-http:httpOk");
    expect(idOf(env(str("MY_TOKEN")))).toBe("skript-ts-http:env");
  });

  it("marks http/env constructs as engine-only", () => {
    expect(
      isEngineOnlyScript(
        script(command("fetch", null, [httpFetch("req1", str("https://example.com"))])),
      ),
    ).toBe(true);
    expect(isEngineOnlyScript(script(onHttpResponse([send(player(), httpBody())])))).toBe(true);
    expect(
      isEngineOnlyScript(
        script(command("env", null, [set(variable("tok"), env(str("MY_TOKEN")))])),
      ),
    ).toBe(true);
    expect(isEngineOnlyScript(welcomeScript)).toBe(false);
  });

  it("refuses to emit http constructs to .sk", () => {
    const scriptWithHttpFetch = script(
      command("fetch", null, [httpFetch("req1", str("https://example.com"))]),
    );
    expect(() => emit(scriptWithHttpFetch)).toThrow(/engine-only/);
  });

  it("validates http ids and timeout bounds", () => {
    expect(() => httpFetch("", str("https://example.com"))).toThrow(RangeError);
    expect(() => httpFetch("   ", str("https://example.com"))).toThrow(RangeError);
    expect(() => httpDownload("", str("https://example.com"), str("x"))).toThrow(RangeError);
    for (const timeoutSeconds of [0, 121, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => httpFetch("a", str("https://example.com"), { timeoutSeconds })).toThrow(
        RangeError,
      );
    }
    expect(() => httpFetch("a", str("https://example.com"), { timeoutSeconds: 1 })).not.toThrow();
    expect(() => httpFetch("a", str("https://example.com"), { timeoutSeconds: 120 })).not.toThrow();
  });
});
