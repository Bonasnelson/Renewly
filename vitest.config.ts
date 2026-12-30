import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)) } },
  // vmThreads: the default pool finds no tests on Windows when the drive letter is lowercase (d:).
  test: { include: ["tests/unit/**/*.test.ts"], pool: "vmThreads" },
});
