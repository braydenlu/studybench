import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { createProgressMiddleware } from "./progress-server.js";

const progressFile = fileURLToPath(new URL("./data/progress.json", import.meta.url));

export default defineConfig({
  server: {
    fs: {
      deny: [".env", ".env.*", "*.{crt,pem}", "**/.git/**", "**/data/**"],
    },
  },
  plugins: [{
    name: "local-progress",
    configureServer(server) {
      server.middlewares.use(createProgressMiddleware(progressFile));
    },
    configurePreviewServer(server) {
      server.middlewares.use(createProgressMiddleware(progressFile));
    },
  }],
});
