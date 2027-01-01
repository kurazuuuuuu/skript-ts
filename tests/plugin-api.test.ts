import { describe, expect, expectTypeOf, it } from "vitest";
import {
  capabilitiesOf,
  defineExtension,
  definePluginApi,
  fmt,
  isEngineOnlyScript,
  onJoin,
  player,
  script,
  send,
  toIr,
  when,
} from "../src/index.js";
import type { Cond, NumExpr, Stmt } from "../src/index.js";

const economy = definePluginApi({
  namespace: "economy",
  plugin: "Vault",
  service: "net.milkbowl.vault.economy.Economy",
  statements: {
    pay: {
      args: { player: "player", amount: "number" },
      call: "depositPlayer($player, $amount)",
    },
  },
  expressions: {
    balance: { args: { player: "player" }, returns: "number", call: "getBalance($player)" },
    places: { returns: "number", call: "fractionalDigits()" },
  },
  conditions: {
    take: {
      args: { player: "player", amount: "number" },
      call: "withdrawPlayer($player, $amount:double).transactionSuccess()",
    },
  },
});

/** The parsed call of a statement declared with it. */
function parsed(call: string, args: Record<string, "number" | "text"> = {}): unknown {
  const api = definePluginApi({
    namespace: "parsed",
    plugin: "P",
    statements: { act: { args, call } },
  });
  const input = Object.fromEntries(Object.keys(args).map((name) => [name, "1"]));
  const act = api.act as (args?: unknown) => Stmt;
  const ir = toIr(script(onJoin([act(input)]))) as {
    pluginApis: { parsed: { statements: { act: { call: unknown } } } };
  };
  return ir.pluginApis.parsed.statements.act.call;
}

describe("definePluginApi", () => {
  it("gives builders typed by the declaration", () => {
    expectTypeOf(economy.pay({ player: player(), amount: 1 })).toEqualTypeOf<Stmt>();
    expectTypeOf(economy.balance({ player: player() })).toEqualTypeOf<NumExpr>();
    expectTypeOf(economy.places()).toEqualTypeOf<NumExpr>();
    expectTypeOf(economy.take({ player: player(), amount: 1 })).toEqualTypeOf<Cond>();
    expectTypeOf(economy.available()).toEqualTypeOf<Cond>();
    // @ts-expect-error the player is missing
    expect(() => economy.balance({})).toThrow("economy:balance: missing argument 'player'");
    // @ts-expect-error a text is not a player
    economy.balance({ player: fmt("Steve") });
    // @ts-expect-error not declared
    expect(economy.withdraw).toBeUndefined();
  });

  it("writes the plugin and the calls that are used into the IR", () => {
    const built = script(
      onJoin([
        when(
          economy.take({ player: player(), amount: 5 }),
          send(player(), fmt(economy.balance({ player: player() }))),
        ),
      ]),
    );
    expect(isEngineOnlyScript(built)).toBe(true);
    const ir = toIr(built);
    expect(ir["extensions"]).toBeUndefined();
    expect(ir["pluginApis"]).toEqual({
      economy: {
        plugin: "Vault",
        service: "net.milkbowl.vault.economy.Economy",
        expressions: {
          balance: {
            args: { player: "player" },
            returns: "number",
            call: [{ name: "getBalance", args: [{ arg: "player" }] }],
          },
        },
        conditions: {
          take: {
            args: { player: "player", amount: "number" },
            call: [
              {
                name: "withdrawPlayer",
                args: [{ arg: "player" }, { arg: "amount", as: "double" }],
              },
              { name: "transactionSuccess", args: [] },
            ],
          },
        },
      },
    });
  });

  it("records the API of a script that only asks whether it is available", () => {
    const ir = toIr(script(onJoin([when(economy.available())])));
    expect(ir["pluginApis"]).toEqual({
      economy: { plugin: "Vault", service: "net.milkbowl.vault.economy.Economy" },
    });
  });

  it("leaves scripts without plugin APIs as they were", () => {
    expect(Object.keys(toIr(script(onJoin([]))))).toEqual(["kind", "body"]);
  });

  it("lists plugin and calls in the capability manifest", () => {
    const caps = capabilitiesOf(
      script(
        onJoin([
          economy.pay({ player: player(), amount: 1 }),
          when(economy.take({ player: player(), amount: 1 })),
        ]),
      ),
    );
    expect(caps.pluginApis).toEqual({
      economy: {
        plugin: "Vault",
        type: "net.milkbowl.vault.economy.Economy",
        calls: [
          "depositPlayer($player, $amount)",
          "withdrawPlayer($player, $amount:double).transactionSuccess()",
        ],
      },
    });
    expect(capabilitiesOf(script(onJoin([])))).not.toHaveProperty("pluginApis");
  });
});

describe("the call of a plugin API", () => {
  it("has methods, fields, arguments and literals", () => {
    expect(parsed("a.b().c( $x , null,true, -1.5, 'it\\'s')", { x: "text" })).toEqual([
      { name: "a" },
      { name: "b", args: [] },
      {
        name: "c",
        args: [{ arg: "x" }, { value: null }, { value: true }, { value: -1.5 }, { value: "it's" }],
      },
    ]);
  });

  it.each([
    ["", "expected the name of a method or field, not the end"],
    ["give($x", 'expected "," or ")", not the end'],
    ["give($x) + 1", 'cannot read it from "+ 1" on'],
    ["give($x) more", 'expected "." or the end, not more'],
    ["give($x).", "expected the name of a method or field, not the end"],
    ["give($y)", "$y is not one of its args"],
    ["give(x)", "expected an argument such as $name, null, true, 1 or 'text', not x"],
    ["give()", "it does not use $x"],
  ])("is refused when it is wrong: %s", (call, problem) => {
    expect(() => parsed(call, { x: "text" })).toThrow(
      `definePluginApi: parsed: act: "${call}": ${problem}`,
    );
  });
});

describe("the declaration of a plugin API", () => {
  const define = (def: object): unknown =>
    definePluginApi({ namespace: "wrong", plugin: "P", ...def });

  it.each([
    [{ service: "a.B", statics: "a.C" }, "give either service or statics, not both"],
    [{ service: "Economy" }, "'Economy' must be the full name of a class"],
    [{ plugin: "" }, "'' is not the name of a plugin"],
    [{ conditions: { available: { call: "a()" } } }, "the name 'available' is taken"],
    [{ statements: { act: { args: { x: "uuid" }, call: "a($x)" } } }, "unknown type 'uuid'"],
    [{ expressions: { level: { call: "a()" } } }, "level: returns is missing"],
  ])("is refused when it is wrong: %j", (def, problem) => {
    expect(() => define(def)).toThrow(problem);
  });

  it("follows the rules of extensions for names", () => {
    expect(() => define({ namespace: "skript-ts" })).toThrow("definePluginApi: namespace");
    expect(() =>
      define({ statements: { act: { call: "a()" } }, conditions: { act: { call: "a()" } } }),
    ).toThrow("builder name 'act' is already used");
  });

  it("replaces, and is replaced by, an extension of the same namespace", () => {
    const first = definePluginApi({
      namespace: "turns",
      plugin: "P",
      statements: { act: { call: "act()" } },
    });
    expect(toIr(script(onJoin([first.act()])))).toHaveProperty("pluginApis.turns");
    const second = defineExtension({
      namespace: "turns",
      version: "1.0.0",
      statements: { act: { args: {} } },
    });
    const ir = toIr(script(onJoin([second.act()])));
    expect(ir).toHaveProperty("extensions.turns", "1.0.0");
    expect(ir).not.toHaveProperty("pluginApis");
  });
});
