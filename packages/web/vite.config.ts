import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import basicSsl from "@vitejs/plugin-basic-ssl";
import viteReact from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";
import tsconfigPaths from "vite-tsconfig-paths";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, "../../", "");

  // Expose non-VITE_ env vars to server-side code (SSR) via process.env.
  // Vite only injects VITE_-prefixed vars by default.
  const serverEnvKeys = ["INTERNAL_API_SECRET", "SERVER_INTERNAL_URL"];
  for (const key of serverEnvKeys) {
    if (env[key] && !process.env[key]) {
      process.env[key] = env[key];
    }
  }

  return {
    envDir: "../../",
    server: {
      host: "0.0.0.0",
      port: 3000,
      https: {},
      proxy: {
        "/socket.io": {
          target: "http://localhost:3001",
          ws: true,
          rewriteWsOrigin: true,
        },
        "/audio": {
          target: "http://localhost:3001",
        },
        "/video": {
          target: "http://localhost:3001",
        },
      },
      allowedHosts: ["charterable-lillianna-unsatirical.ngrok-free.dev"],
    },
    plugins: [basicSsl(), tailwindcss(), tsconfigPaths(), tanstackStart(), viteReact()],
  };
});
