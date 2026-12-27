import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@contracts": fileURLToPath(new URL("../contracts/ts", import.meta.url)),
      "@web": fileURLToPath(new URL("../web/src/lib", import.meta.url)),
    },
  },
  test: { include: ["tests/**/*.test.ts"], testTimeout: 20_000 },
});
