import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { addonDefinitions } from "./addon-definitions.js";

const java = (name: string): string =>
  readFileSync(
    new URL(`../engine/src/main/java/net/krz/skriptts/addons/${name}.java`, import.meta.url),
    "utf8",
  );
const VERSION = /String version\(\) \{\s*return "([^"]+)";/;

/** A construct with its handler, up to the next construct. */
const CONSTRUCT =
  /\.(statement|expression|condition|event)\("(\w+)"(.*?)(?=\.(?:statement|expression|condition|event)\("|$)/gs;
/** An argument that a handler reads. */
const ARGUMENT = /(?:call\.(?!event|setEvent)\w+\(|literal\(call, )"(\w+)"|timeoutOf\(call\)/g;

const argumentsOf = (constructs: Record<string, { args: object }> = {}) =>
  Object.fromEntries(
    Object.entries(constructs).map(([name, { args }]) => [name, Object.keys(args).sort()]),
  );

// The engine refuses every script of an addon whose constructs or
// versions differ, and an argument of another name has no value.
it("defines the same constructs, arguments and version in TypeScript and in Java", async () => {
  const typescript = (await addonDefinitions()).map((definition) => [
    definition.namespace,
    {
      version: definition.version,
      statement: argumentsOf(definition.statements),
      expression: argumentsOf(definition.expressions),
      condition: argumentsOf(definition.conditions),
      event: Object.keys(definition.events ?? {}).sort(),
    },
  ]);
  const registered = [...java("Addons").matchAll(/addons\.put\("([^"]+)", new (\w+)\(/g)];
  const engine = registered.map(([, namespace, className]) => {
    const source = java(className as string);
    const constructs = [...source.matchAll(CONSTRUCT)];
    const timeout = /timeoutOf.*?"(\w+)"/s.exec(java("Addon"))![1]!;
    const handlers = (category: string) =>
      Object.fromEntries(
        constructs.flatMap(([, kind, name, handler]) => {
          if (kind !== category) return [];
          const read = [...handler!.matchAll(ARGUMENT)].map((m) => m[1] ?? timeout);
          return [[name, [...new Set(read)].sort()]];
        }),
      );
    return [
      namespace,
      {
        version: (VERSION.exec(source) ?? VERSION.exec(java("Addon")))?.[1],
        statement: handlers("statement"),
        expression: handlers("expression"),
        condition: handlers("condition"),
        event: Object.keys(handlers("event")).sort(),
      },
    ];
  });
  expect(engine).not.toEqual([]);
  expect(Object.fromEntries(engine)).toEqual(Object.fromEntries(typescript));
});
