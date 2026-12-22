import react from "@vitejs/plugin-react";
import autoprefixer from "autoprefixer";
import tailwindcss from "tailwindcss";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  css: { postcss: { plugins: [tailwindcss({ content: ["./index.html", "./src/*.jsx"] }), autoprefixer()] } },
  // Only used by "npm run dev": passes live messages on to server.js
  server: { host: true, proxy: { "/socket.io": { target: "http://localhost:3001", ws: true } } },
});
