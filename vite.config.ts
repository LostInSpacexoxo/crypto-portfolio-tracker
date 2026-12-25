import { defineConfig } from "vite";
export default defineConfig(({ mode }) => ({
  root: "web",
  base: "./",
  envDir: false,
  define: { __DEMO__: JSON.stringify(mode === "demo") },
  build: {
    outDir: mode === "demo" ? "../dist-demo" : "../dist",
    emptyOutDir: true,
  },
}));
