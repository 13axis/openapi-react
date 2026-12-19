import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    server: {
      deps: {
        // Bundled with the tests so the `@tanstack/react-query` mock reaches it too.
        inline: ["openapi-react-query"],
      },
    },
  },
});
