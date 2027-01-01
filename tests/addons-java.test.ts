import { readdirSync, readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import type { defineExtension } from "../src/index.js";

type Definition = Parameters<typeof defineExtension>[0];

const defined: Definition[] = [];
vi.mock("../src/extension.js", async (original) => {
  const real = await original<{ defineExtension: typeof defineExtension }>();
  const spy = (definition: Definition) => {
    defined.push(definition);
    return real.defineExtension(definition);
  };
  return { ...real, defineExtension: spy };
});

const java = (name: string): string =>
  readFileSync(
    new URL(`../engine/src/main/java/net/krz/skriptts/addons/${name}.java`, import.meta.url),
    "utf8",
  );
const VERSION = /String version\(\) \{\s*return "([^"]+)";/;

// The engine refuses every script of an addon whose two halves differ.
it("defines the same constructs and version in TypeScript and in Java", async () => {
  for (const addon of readdirSync(new URL("../src/addons/", import.meta.url))) {
    await import(`../src/addons/${addon}/index.ts`);
  }
  const typescript = defined.map((definition) => [
    definition.namespace,
    {
      version: definition.version,
      statement: Object.keys(definition.statements ?? {}).sort(),
      expression: Object.keys(definition.expressions ?? {}).sort(),
      condition: Object.keys(definition.conditions ?? {}).sort(),
      event: Object.keys(definition.events ?? {}).sort(),
    },
  ]);
  const registered = [...java("Addons").matchAll(/addons\.put\("([^"]+)", new (\w+)\(/g)];
  const engine = registered.map(([, namespace, className]) => {
    const source = java(className as string);
    const names = (category: string): string[] =>
      [...source.matchAll(new RegExp(`\\.${category}\\("(\\w+)"`, "g"))].map((m) => m[1]!).sort();
    return [
      namespace,
      {
        version: (VERSION.exec(source) ?? VERSION.exec(java("Addon")))?.[1],
        statement: names("statement"),
        expression: names("expression"),
        condition: names("condition"),
        event: names("event"),
      },
    ];
  });
  expect(engine).not.toEqual([]);
  expect(Object.fromEntries(engine)).toEqual(Object.fromEntries(typescript));
});
