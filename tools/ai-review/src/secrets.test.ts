import { expect, test } from "vitest";
import { redactSecrets } from "./secrets.ts";

test("redactSecrets は環境変数のトークンと追加の値を伏せる", () => {
  const env = { GH_TOKEN: "ghs_abcdefgh", CLAUDE_CODE_OAUTH_TOKEN: "sk-ant-oat01-xyz" };
  expect(
    redactSecrets("a ghs_abcdefgh b sk-ant-oat01-xyz c extra-secret", ["extra-secret"], env),
  ).toBe("a *** b *** c ***");
});

test("redactSecrets は短すぎる値を伏せない", () => {
  expect(redactSecrets("abc", ["a"], {})).toBe("abc");
});
