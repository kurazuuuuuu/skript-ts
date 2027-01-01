import { describe, expect, it } from "vitest";
import {
  broadcast,
  defineExtension,
  emit,
  extCondition,
  extEvent,
  extExpression,
  extStatement,
  emitWithMap,
  fmt,
  isEngineOnlyScript,
  onJoin,
  player,
  script,
  str,
  toIr,
  unless,
  variable,
  when,
} from "../src/index.js";
import type { NumExpr, Stmt } from "../src/index.js";

const shout = defineExtension({
  namespace: "shout",
  version: "1.2.0",
  statements: {
    yell: extStatement({
      args: { message: "text", times: "numberLiteral?" },
      sk: (a) => `broadcast ${a.message}` + (a.times === undefined ? "" : ` # x${a.times}`),
    }),
    twice: extStatement({
      args: { message: "text" },
      sk: (a) => `broadcast ${a.message}\nbroadcast ${a.message}`,
    }),
  },
  expressions: {
    nameLength: extExpression({
      args: { target: "player" },
      returns: "number",
      sk: (a) => `length of name of ${a.target}`,
    }),
  },
  conditions: {
    isLoud: extCondition({
      args: { target: "player" },
      sk: (a) => `${a.target} is sprinting`,
      skNot: (a) => `${a.target} is not sprinting`,
    }),
    isQuiet: extCondition({ args: { target: "player" }, sk: (a) => `${a.target} is sneaking` }),
  },
  events: {
    rainStart: extEvent({ args: {}, sk: () => "on weather change to rain" }),
  },
});

const coins = defineExtension({
  namespace: "coins",
  version: "1.0.0",
  statements: { give: { args: { target: "player", amount: "number" } } },
  expressions: { balance: { args: { target: "player" }, returns: "number" } },
  events: { paid: { args: { currency: "textLiteral" } } },
});

const without = (key: string) => (name: string, value: unknown) =>
  name === key ? undefined : value;

describe("defineExtension builders", () => {
  it("build namespaced nodes, wrapping plain values into expressions", () => {
    const stmt = shout.yell({ message: "hi", times: 3 });
    expect(stmt).toMatchObject({
      kind: "extStmt",
      id: "shout:yell",
      args: { message: { kind: "string", value: "hi" }, times: 3 },
    });
    expect(coins.balance({ target: player() })).toEqual({
      kind: "extExpr",
      id: "coins:balance",
      args: { target: { kind: "player" } },
    });
  });

  it("give the context of an event to a body written as a function", () => {
    const context = { currency: () => str("gold") };
    const shop = defineExtension({
      namespace: "shop",
      version: "1.0.0",
      events: {
        opened: { args: {}, context },
        sold: { args: { item: "textLiteral" }, context },
        closed: extEvent({ args: {}, context, sk: () => "on weather change" }),
        plain: { args: {} },
      },
    });
    const said = [broadcast("gold")];
    const body = (ctx: typeof context) => [broadcast(ctx.currency())];
    const bodyOf = (event: unknown) => JSON.parse(JSON.stringify(event, without("loc"))).body;
    const expected = JSON.parse(JSON.stringify(said, without("loc")));
    expect(bodyOf(shop.onOpened((ctx) => [broadcast(ctx.currency())]))).toEqual(expected);
    expect(bodyOf(shop.onSold({ item: "x" }, body))).toEqual(expected);
    expect(bodyOf(shop.onClosed((ctx) => [broadcast(ctx.currency())]))).toEqual(expected);
    expect(bodyOf(shop.onOpened(said))).toEqual(expected);
    expect(bodyOf(shop.onPlain(() => said))).toEqual(expected);
    expect(shop.onOpened(body, { priority: "high" })).toMatchObject({ priority: "high" });
    // @ts-expect-error the context has no such value
    expect(() => shop.onOpened((ctx) => [broadcast(ctx.price())])).toThrow();
  });

  it("leave absent optional arguments out of the node", () => {
    expect(shout.yell({ message: "hi" })).toMatchObject({ args: { message: {} } });
    expect(Object.keys((shout.yell({ message: "hi" }) as { args: object }).args)).toEqual([
      "message",
    ]);
  });

  it("reject missing, unknown and mistyped arguments at build time", () => {
    const yell = shout.yell as unknown as (a: unknown) => Stmt;
    expect(() => yell({})).toThrow("shout:yell: missing argument 'message'");
    expect(() => yell({ message: "a", loud: true })).toThrow("unknown argument 'loud'");
    expect(() => yell({ message: "a", times: "3" })).toThrow("must be a number literal");
  });

  it("take template and variable slots", () => {
    const ledger = defineExtension({
      namespace: "ledger",
      version: "1.0.0",
      statements: { record: { args: { entry: "template", into: "variable?" } } },
    });
    const stmt = ledger.record({ entry: fmt("paid ", player()), into: variable("last") });
    expect(stmt).toMatchObject({
      kind: "extStmt",
      id: "ledger:record",
      args: {
        entry: { kind: "format", parts: ["paid ", { kind: "player" }] },
        into: { kind: "variable", name: "last" },
      },
    });
    const record = ledger.record as unknown as (a: unknown) => Stmt;
    expect(() => record({ entry: "x", into: str("last") })).toThrow(
      "ledger:record: argument 'into' must be a variable",
    );
  });

  it("take text-list literals, copied and checked, on events and statements", () => {
    const board = defineExtension({
      namespace: "board",
      version: "1.0.0",
      statements: {
        post: extStatement({
          args: { tags: "textListLiteral" },
          sk: (a) => `broadcast "${a.tags}"`,
        }),
      },
      events: { posted: { args: { channels: "textListLiteral?" } } },
    });
    const tags = ["news", "event"];
    const stmt = board.post({ tags });
    tags.push("late");
    expect(stmt).toMatchObject({
      kind: "extStmt",
      id: "board:post",
      args: { tags: ["news", "event"] },
    });
    expect(board.onPosted({ channels: ["a"] }, [])).toMatchObject({
      kind: "extEvent",
      id: "board:posted",
      args: { channels: ["a"] },
    });
    expect(emit(script(onJoin([stmt])))).toContain('broadcast "news, event"');
    const post = board.post as unknown as (a: unknown) => Stmt;
    expect(() => post({ tags: "news" })).toThrow("must be a list of string literals");
    expect(() => post({ tags: ["news", 1] })).toThrow("must be a list of string literals");
  });

  it("reject invalid namespaces, versions, names and argument types", () => {
    expect(() => defineExtension({ namespace: "Bad", version: "1.0.0" })).toThrow("namespace");
    expect(() => defineExtension({ namespace: "skript-ts", version: "1.0.0" })).toThrow(
      "namespace",
    );
    expect(() => defineExtension({ namespace: "ok", version: "1.0" })).toThrow("MAJOR.MINOR.PATCH");
    expect(() =>
      defineExtension({
        namespace: "bad-args",
        version: "1.0.0",
        statements: { s: { args: { x: "vector" as never } } },
      }),
    ).toThrow("unknown type 'vector'");
    expect(() =>
      defineExtension({
        namespace: "clash",
        version: "1.0.0",
        statements: { a: { args: {} } },
        expressions: { a: { args: {}, returns: "number" } },
      }),
    ).toThrow("builder name 'a' is already used");
    expect(() =>
      defineExtension({
        namespace: "bad-event",
        version: "1.0.0",
        events: { e: { args: { who: "player" as never } } },
      }),
    ).toThrow("event argument 'who' must be a literal slot");
  });
});

describe("emit through extension definitions", () => {
  it("emits statements, expressions, conditions and events via sk", () => {
    const prog = script(
      onJoin([
        shout.yell({ message: fmt("Hello ", player()), times: 2 }),
        shout.twice({ message: "x" }),
        broadcast(fmt("len ", shout.nameLength({ target: player() }))),
        when(shout.isLoud({ target: player() }), broadcast("loud")),
        unless(shout.isLoud({ target: player() }), broadcast("calm")),
      ]),
      shout.onRainStart([broadcast("rain")], { priority: "low" }),
    );
    expect(emit(prog)).toBe(
      [
        "on join:",
        '    broadcast "Hello %player%" # x2',
        '    broadcast "x"',
        '    broadcast "x"',
        '    broadcast "len %length of name of player%"',
        "    if player is sprinting:",
        '        broadcast "loud"',
        "    if player is not sprinting:",
        '        broadcast "calm"',
        "",
        "on weather change to rain with priority low:",
        '    broadcast "rain"',
        "",
      ].join("\n"),
    );
    expect(isEngineOnlyScript(prog)).toBe(false);
  });

  it("maps every line of a multi-line statement back to the call site", () => {
    const { lines } = emitWithMap(script(onJoin([shout.twice({ message: "x" })])));
    expect(lines[1]?.ts?.file).toMatch(/extension\.test\.ts$/);
    expect(lines[2]?.ts).toEqual(lines[1]?.ts);
  });

  it("refuses a negated condition that has no skNot form", () => {
    const prog = script(onJoin([unless(shout.isQuiet({ target: player() }), broadcast("x"))]));
    expect(() => emit(prog)).toThrow("has no skNot form");
  });

  it("treats constructs without sk as engine-only", () => {
    const prog = script(
      onJoin([coins.give({ target: player(), amount: 5 })]),
      coins.onPaid({ currency: "gold" }, [broadcast("paid")]),
    );
    expect(isEngineOnlyScript(prog)).toBe(true);
    expect(() => emit(prog)).toThrow("'coins:give' is engine-only");
  });
});

describe("extension IR", () => {
  it("records the namespaces and versions a script uses, sorted", () => {
    const prog = script(
      onJoin([coins.give({ target: player(), amount: shout.nameLength({ target: player() }) })]),
    );
    const ir = toIr(prog);
    expect(ir["extensions"]).toEqual({ coins: "1.0.0", shout: "1.2.0" });
    expect(JSON.stringify(ir)).not.toContain('"loc"');
  });

  it("leaves scripts without extensions unchanged", () => {
    expect(toIr(script(onJoin([broadcast("x")])))).not.toHaveProperty("extensions");
  });

  it("carries event arguments and priority", () => {
    const ir = toIr(script(coins.onPaid({ currency: "gold" }, [], { priority: "high" })));
    expect(ir["body"]).toEqual([
      {
        kind: "extEvent",
        id: "coins:paid",
        args: { currency: "gold" },
        body: [],
        priority: "high",
      },
    ]);
  });
});

// Compile-time checks; `pnpm typecheck` verifies the
// ts-expect-error lines (never called).
function extensionTypeChecks(): void {
  extStatement({
    args: { a: "text", b: "number?" },
    sk: (x) => {
      const a: string = x.a;
      const b: string | undefined = x.b;
      // @ts-expect-error no such slot
      void x.c;
      return a + String(b);
    },
  });
  const n: NumExpr = coins.balance({ target: player() });
  void n;
  // @ts-expect-error the target slot takes a player, not a number
  coins.balance({ target: 1 });
  // @ts-expect-error amount is required
  coins.give({ target: player() });
  // @ts-expect-error a literal slot takes a plain string, not an expression
  coins.onPaid({ currency: fmt("x") }, []);
  // @ts-expect-error a balance is a number, not a player
  coins.give({ target: coins.balance({ target: player() }), amount: 1 });
}
void extensionTypeChecks;
