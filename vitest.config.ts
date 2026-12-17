import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  test: {
    globals: true,
    environment: "node",
    include: ["src/modules/abc-sheet-generator/**/*.test.ts", "src/modules/json-toolkit/**/*.test.ts"],
    coverage: {
      include: ["src/modules/abc-sheet-generator/utils/{tokenizer,splitter,headerParser,voiceParser,abcParser}.ts"],
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
});
