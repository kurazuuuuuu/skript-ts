import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    env: { AI_REVIEW_CONFIG: fileURLToPath(new URL("src/test-config.json", import.meta.url)) },
  },
});
