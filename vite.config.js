import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  test: {
    environment: "node",
    setupFiles: ["tests/setup.js"],
  },
});
