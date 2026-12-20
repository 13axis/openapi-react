import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    server: {
      deps: {
        // Bundled with the tests so the `@tanstack/react-query` mock in query.test.ts reaches
        // it too (hooks.test.ts runs both libraries on the real one).
        inline: ["openapi-react-query"],
      },
    },
  },
});
