import { describe, expect, it } from "vitest";
import {
  type Stmt,
  type TextExpr,
  broadcast,
  capabilitiesOf,
  command,
  defineExtension,
  executeConsoleCommand,
  fmt,
  hasPermission,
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
import { wsConnect } from "../src/addons/websockets/index.js";

describe("capabilitiesOf", () => {
  it("reports an empty manifest for a script that only talks to players", () => {
    expect(capabilitiesOf(script(onJoin([broadcast("hi")])))).toEqual({
      engineOnly: false,
      events: ["join"],
      commands: [],
      permissionsChecked: [],
      consoleCommands: [],
      http: [],
      websocket: [],
      resourcePacks: [],
      cloudflare: { d1: [], r2: [] },
      env: [],
      databases: [],
      files: { read: false, write: false },
      placeholders: { serves: [], evaluates: false },
      extensions: {},
    });
  });

  it("collects commands, permissions and console commands", () => {
    const caps = capabilitiesOf(
      script(
        command("spawn", null, [executeConsoleCommand("say hi")], {
          permission: "kama.spawn",
          aliases: ["s"],
        }),
        onJoin([
          when(hasPermission(player(), "kama.vip"), executeConsoleCommand(fmt("kick ", player()))),
        ]),
      ),
    );
    expect(caps.commands).toEqual([{ name: "spawn", permission: "kama.spawn", aliases: ["s"] }]);
    expect(caps.permissionsChecked).toEqual(["kama.spawn", "kama.vip"]);
    expect(caps.consoleCommands).toEqual([null, "say hi"]);
  });

  it("reports literal URLs, origins of URLs with a literal prefix, and nothing for dynamic ones", () => {
    const caps = capabilitiesOf(
      script(
        onJoin([
          httpFetch("a", str("https://API.example.com/v1/x")),
          httpFetch("b", fmt("https://stats.example.net/p/", player())),
          httpFetch("c", fmt("https://", player(), ".example.org/")),
          httpFetch("d", env(str("URL"))),
          wsConnect("w", str("wss://ws.example.com:8443/socket")),
        ]),
      ),
    );
    // The two fully dynamic URLs are one entry: identical entries merge.
    expect(caps.http).toEqual([
      { url: null, origin: null },
      { url: null, origin: "https://stats.example.net" },
      { url: "https://API.example.com/v1/x", origin: "https://api.example.com" },
    ]);
    expect(caps.websocket).toEqual([
      { url: "wss://ws.example.com:8443/socket", origin: "wss://ws.example.com:8443" },
    ]);
    expect(caps.env).toEqual(["URL"]);
    expect(caps.engineOnly).toBe(true);
  });

  it("drops database credentials and paths", () => {
    const caps = capabilitiesOf(
      script(
        onJoin([
          dbExecute(dataSource(str("mysql://user:secret@db.local:3306/kama")), str("select 1")),
          dbExecute(dataSource(str("sqlite:data/kama.db")), str("select 1")),
        ]),
      ),
    );
    expect(caps.databases).toEqual(["mysql://db.local:3306", "sqlite"]);
    expect(JSON.stringify(caps)).not.toContain("secret");
  });

  it("collects files, Cloudflare handles, placeholders and extensions", () => {
    const ext = defineExtension({
      namespace: "capstest",
      version: "2.1.0",
      statements: { ping: { args: {} } },
      events: { tick: { args: {} } },
    });
    const caps = capabilitiesOf(
      script(
        onJoin([
          fileWrite(str("log.txt"), str("x")),
          set(variable("t"), fileContents(str("motd.txt"))),
          cfD1Query("q", "main", str("select 1")),
          ext.ping(),
        ]),
        onPlaceholderRequest("kama", []),
        ext.onTick([]),
      ),
    );
    expect(caps.files).toEqual({ read: true, write: true });
    expect(caps.cloudflare).toEqual({ d1: ["main"], r2: [] });
    expect(caps.placeholders).toEqual({ serves: ["kama"], evaluates: false });
    expect(caps.events).toEqual([
      "capstest:tick",
      "join",
      "skript-ts-placeholders:placeholderRequest",
    ]);
    expect(caps.extensions).toEqual({
      capstest: "2.1.0",
      "skript-ts-cloudflare": "1.0.0",
      "skript-ts-files": "1.0.0",
      "skript-ts-placeholders": "1.0.0",
    });
  });

  // The ids in src/capabilities.ts are plain text: a builder missing here could lose its entry unnoticed.
  it("knows every construct of an addon that reaches files, R2, HTTP or placeholders", () => {
    const [text, url] = [str("x"), str("https://example.com/x")];
    const shows = (value: TextExpr): Stmt => broadcast(value);
    const read = { files: { read: true, write: false } };
    const write = { files: { read: false, write: true } };
    const r2 = { cloudflare: { d1: [], r2: ["main"] } };
    const download = { http: [{ url: "https://example.com/x", origin: "https://example.com" }] };
    for (const [statement, expected] of [
      [shows(fileContents(text)), read],
      [shows(fileLine(text, 1)), read],
      [shows(fmt(fileLineCount(text))), read],
      [when(fileExists(text), shows(str("yes"))), read],
      [fileCreate(text), write],
      [dirCreate(text), write],
      [fileDelete(text), write],
      [fileWrite(text, text), write],
      [fileAppend(text, text), write],
      [httpDownload("d", url, text), { ...write, ...download }],
      [cfR2Get("g", "main", text, text, text), { ...write, ...r2 }],
      [cfR2Put("p", "main", text, text, text), r2],
      [cfR2Head("h", "main", text, text), r2],
      [cfR2Delete("d", "main", text, text), r2],
      [cfR2List("l", "main", text), r2],
      [cfR2Presign("s", "main", text, text, 60), r2],
      [shows(placeholderValue(player(), text)), { placeholders: { serves: [], evaluates: true } }],
    ] as const) {
      expect(capabilitiesOf(script(onJoin([statement]))), JSON.stringify(statement)).toMatchObject(
        expected,
      );
    }
  });
});
