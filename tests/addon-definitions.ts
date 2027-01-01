import { readdirSync } from "node:fs";
import { vi } from "vitest";
import type { defineExtension } from "../src/index.js";

type Definition = Parameters<typeof defineExtension>[0];

/** What every addon in src/addons/ passes to defineExtension. */
export async function addonDefinitions(): Promise<Definition[]> {
  const definitions: Definition[] = [];
  vi.resetModules();
  vi.doMock("../src/extension.js", async (original) => {
    const real = await original<{ defineExtension: typeof defineExtension }>();
    const defineAndKeep = (definition: Definition) => {
      definitions.push(definition);
      return real.defineExtension(definition);
    };
    return { ...real, defineExtension: defineAndKeep };
  });
  for (const addon of readdirSync(new URL("../src/addons/", import.meta.url))) {
    await import(`../src/addons/${addon}/index.ts`);
  }
  vi.doUnmock("../src/extension.js");
  vi.resetModules();
  return definitions;
}
