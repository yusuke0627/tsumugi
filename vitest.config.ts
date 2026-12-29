import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: {
    alias: {
      "@tsumugi/core": path.resolve(__dirname, "packages/core/src/index.ts"),
      "@tsumugi/server": path.resolve(__dirname, "packages/server/src/index.ts"),
    },
  },
  test: {
    include: ["packages/**/tests/**/*.test.ts"],
    environment: "node",
  },
});
