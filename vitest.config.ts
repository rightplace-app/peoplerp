// Test-only resolution: one React for the page and the linked packages it imports.
import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // Linked packages and their own dependencies go through the alias below, too.
  test: { server: { deps: { inline: [/rightplace-project/] } } },
  resolve: {
    dedupe: ["react", "react-dom"],
    alias: {
      react: path.resolve(__dirname, "node_modules/react"),
      "react-dom": path.resolve(__dirname, "node_modules/react-dom"),
    },
  },
});
