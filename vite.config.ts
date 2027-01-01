import { configDefaults } from "vitest/config";
import { defineConfig } from "vite-plus";

export default defineConfig({
  // Oxfmt (via `vp fmt`). Options follow the Prettier-compatible
  // defaults; the codebase is written in that style (double quotes,
  // semicolons, trailing commas), so only deviations are normalized.
  fmt: {
    // .ir.json fixtures are the exact compact output of emitIr();
    // formatting them would re-add the indentation the IR drops.
    // Coverage tables are generated from docs/coverage/skript-2.17.1.json
    // by tools/coverage/generate.ts; formatting them would break the
    // generated-files-match-data test.
    ignorePatterns: [
      "tests/fixtures/*.ir.json",
      "docs/coverage.md",
      "docs/coverage.ja.md",
      "docs/coverage/*.json",
    ],
  },
  // tools/ai-review is a separate package with its own vitest config
  // and test settings (`pnpm --dir tools/ai-review test`).
  test: {
    exclude: [...configDefaults.exclude, "tools/**"],
    // Only there to end a test that hangs. The hook runs the tests at a
    // low priority, and 5 s are too few for some on a busy machine.
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
  // Oxlint (via `vp lint`). Type-aware linting and type checking run
  // through tsgolint, so `vp check` covers format, lint, and types.
  lint: {
    options: {
      typeAware: true,
      typeCheck: true,
    },
    rules: {
      // The builder API models Skript's if/then structure with AST
      // nodes that carry a literal `then` branch field; they are not
      // promises, so this rule is a false positive by design here.
      "unicorn/no-thenable": "off",
    },
    // The line between the core and the addons (docs/reference/addons.md).
    overrides: [
      {
        files: ["src/**"],
        // The tools stand above both.
        excludeFiles: ["src/addons/**", "src/cli/**", "src/cli.ts", "src/preview/**"],
        rules: {
          "no-restricted-imports": [
            "error",
            {
              patterns: [
                {
                  group: ["**/addons/**"],
                  message: "The core does not know the addons. Move what both need into the core.",
                },
              ],
            },
          ],
        },
      },
      {
        files: ["src/addons/**"],
        rules: {
          "no-restricted-imports": [
            "error",
            {
              patterns: [
                {
                  group: ["../**", "!../../index.js", "!../*/index.js"],
                  message: "An addon uses only ../../index.js and the index.js of other addons.",
                },
              ],
            },
          ],
        },
      },
    ],
  },
});
