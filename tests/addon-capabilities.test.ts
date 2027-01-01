import { describe, expect, it } from "vitest";
import {
  type ScriptCapabilities,
  type Stmt,
  type TextExpr,
  type TopLevel,
  broadcast,
  capabilitiesOf,
  fmt,
  onJoin,
  player,
  script,
  set,
  str,
  variable,
  when,
} from "../src/index.js";
import {
  cfD1Query,
  cfR2Delete,
  cfR2Get,
  cfR2Head,
  cfR2List,
  cfR2Presign,
  cfR2Put,
} from "../src/addons/cloudflare/index.js";
import { dataSource, dbExecute } from "../src/addons/database/index.js";
import {
  dirCreate,
  fileAppend,
  fileContents,
  fileCreate,
  fileDelete,
  fileExists,
  fileLine,
  fileLineCount,
  fileWrite,
} from "../src/addons/files/index.js";
import { env, httpDownload, httpFetch } from "../src/addons/http/index.js";
import { onPlaceholderRequest, placeholderValue } from "../src/addons/placeholders/index.js";
import { wsConnect, wsSend } from "../src/addons/websockets/index.js";
import { addonDefinitions } from "./addon-definitions.js";

type Reach = Omit<ScriptCapabilities, "engineOnly" | "events" | "extensions">;

/** What a script reaches, whatever events it listens to. */
function reachOf(...body: (Stmt | TopLevel)[]): Reach {
  const top = body.filter((node): node is TopLevel => node.kind === "extEvent");
  const statements = body.filter((node): node is Stmt => node.kind !== "extEvent");
  const {
    engineOnly: _engineOnly,
    events: _events,
    extensions: _extensions,
    ...reach
  } = capabilitiesOf(script(onJoin(statements), ...top));
  return reach;
}

const nothing = reachOf();
const text = str("x");
const url = str("https://example.com/x");
const target = { url: "https://example.com/x", origin: "https://example.com" };
const unknown = { url: null, origin: null };
const shows = (value: TextExpr): Stmt => broadcast(value);
const read = { files: { read: true, write: false } };
const write = { files: { read: false, write: true } };
const r2 = { cloudflare: { d1: [], r2: ["main"] } };

const REACHES: Record<string, readonly [Stmt | TopLevel, Partial<Reach>]> = {
  "skript-ts-cloudflare:cfD1Query": [
    cfD1Query("q", "main", text),
    { cloudflare: { d1: ["main"], r2: [] } },
  ],
  "skript-ts-cloudflare:cfR2Delete": [cfR2Delete("d", "main", text, text), r2],
  "skript-ts-cloudflare:cfR2Get": [cfR2Get("g", "main", text, text, text), { ...r2, ...write }],
  "skript-ts-cloudflare:cfR2Head": [cfR2Head("h", "main", text, text), r2],
  "skript-ts-cloudflare:cfR2List": [cfR2List("l", "main", text), r2],
  "skript-ts-cloudflare:cfR2Presign": [cfR2Presign("s", "main", text, text, 60), r2],
  "skript-ts-cloudflare:cfR2Put": [cfR2Put("p", "main", text, text, text), { ...r2, ...read }],
  "skript-ts-database:dataSource": [
    set(variable("db"), dataSource(str("sqlite:x.db"))),
    { databases: ["sqlite"] },
  ],
  "skript-ts-database:dbExecute": [dbExecute(variable("db"), text), { databases: [null] }],
  "skript-ts-files:dirCreate": [dirCreate(text), write],
  "skript-ts-files:fileAppend": [fileAppend(text, text), write],
  "skript-ts-files:fileContents": [shows(fileContents(text)), read],
  "skript-ts-files:fileCreate": [fileCreate(text), write],
  "skript-ts-files:fileDelete": [fileDelete(text), write],
  "skript-ts-files:fileExists": [when(fileExists(text), shows(text)), read],
  "skript-ts-files:fileLine": [shows(fileLine(text, 1)), read],
  "skript-ts-files:fileLineCount": [shows(fmt(fileLineCount(text))), read],
  "skript-ts-files:fileWrite": [fileWrite(text, text), write],
  "skript-ts-http:env": [shows(env(str("HOME"))), { env: ["HOME"] }],
  "skript-ts-http:httpDownload": [httpDownload("d", url, text), { http: [target], ...write }],
  "skript-ts-http:httpFetch": [httpFetch("f", url), { http: [target] }],
  "skript-ts-placeholders:placeholderRequest": [
    onPlaceholderRequest("mine", []),
    { placeholders: { serves: ["mine"], evaluates: false } },
  ],
  "skript-ts-placeholders:placeholderValue": [
    shows(placeholderValue(player(), text)),
    { placeholders: { serves: [], evaluates: true } },
  ],
  "skript-ts-websockets:wsConnect": [wsConnect("w", url), { websocket: [target] }],
  "skript-ts-websockets:wsSend": [wsSend("w", text), { websocket: [unknown] }],
};

/** They hear of an answer, read a part of it, or stay inside the server. */
const REACH_NOTHING = [
  "skript-ts-cloudflare:cfError",
  "skript-ts-cloudflare:cfId",
  "skript-ts-cloudflare:cfOk",
  "skript-ts-cloudflare:cfR2Size",
  "skript-ts-cloudflare:cfResponse",
  "skript-ts-cloudflare:cfSignedUrl",
  "skript-ts-database:dbLastError",
  "skript-ts-http:httpBody",
  "skript-ts-http:httpError",
  "skript-ts-http:httpId",
  "skript-ts-http:httpOk",
  "skript-ts-http:httpResponse",
  "skript-ts-http:httpSavedPath",
  "skript-ts-http:httpStatus",
  "skript-ts-placeholders:placeholderIdentifier",
  "skript-ts-placeholders:placeholderPrefix",
  "skript-ts-placeholders:setPlaceholderResult",
  "skript-ts-timers:timerActive",
  "skript-ts-timers:timerComplete",
  "skript-ts-timers:timerCreate",
  "skript-ts-timers:timerId",
  "skript-ts-timers:timerPause",
  "skript-ts-timers:timerResume",
  "skript-ts-timers:timerStop",
  "skript-ts-timers:timerTick",
  "skript-ts-timers:timerTimeLeft",
  "skript-ts-websockets:wsClose",
  "skript-ts-websockets:wsDisconnect",
  "skript-ts-websockets:wsId",
  "skript-ts-websockets:wsMessage",
  "skript-ts-websockets:wsOpen",
  "skript-ts-websockets:wsText",
];

describe("the capabilities of the addons", () => {
  it("are decided for every construct", async () => {
    const constructs = (await addonDefinitions()).flatMap((addon) =>
      [addon.statements, addon.expressions, addon.conditions, addon.events].flatMap((defs) =>
        Object.keys(defs ?? {}).map((name) => `${addon.namespace}:${name}`),
      ),
    );
    expect(
      [...Object.keys(REACHES), ...REACH_NOTHING].sort(),
      `Does a new construct read or write files, or send something out of the server? Then report it
in src/capabilities.ts and add it to REACHES, otherwise to REACH_NOTHING`,
    ).toEqual(constructs.sort());
  });

  it.each(Object.entries(REACHES))("report what %s reaches", (id, [node, expected]) => {
    expect(JSON.stringify(node)).toContain(`"${id}"`);
    expect(reachOf(node)).toEqual({ ...nothing, ...expected });
  });

  it("take a connection or data source of another script for an unknown destination", () => {
    const db = variable("db");
    const source = set(db, dataSource(str("mysql://db.example.com/x")));
    expect(reachOf(wsConnect("w", url), wsSend("w", text)).websocket).toEqual([target]);
    expect(reachOf(wsConnect("w", url), wsSend("other", text)).websocket).toEqual([
      unknown,
      target,
    ]);
    expect(reachOf(source, dbExecute(db, text)).databases).toEqual(["mysql://db.example.com"]);
    expect(reachOf(source, dbExecute(variable("DB"), text)).databases).toEqual([
      "mysql://db.example.com",
    ]);
    expect(reachOf(source, dbExecute(variable("other"), text)).databases).toEqual([
      null,
      "mysql://db.example.com",
    ]);
    // What the variable holds may be either of the two.
    expect(reachOf(source, set(db, variable("shared")), dbExecute(db, text)).databases).toEqual([
      null,
      "mysql://db.example.com",
    ]);
    expect(reachOf(dbExecute(dataSource(str("sqlite:x.db")), text)).databases).toEqual(["sqlite"]);
  });
});
