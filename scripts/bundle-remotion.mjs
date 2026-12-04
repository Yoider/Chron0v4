import path from "node:path";
import { fileURLToPath } from "node:url";
import { bundle } from "@remotion/bundler";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, "..");
const entryPoint = path.join(projectRoot, "src", "remotion", "index.ts");
const outDir = path.join(projectRoot, ".remotion-bundle");

console.log("[bundle-remotion] Bundling", entryPoint, "->", outDir);

await bundle({
  entryPoint,
  outDir,
  webpackOverride: (config) => ({
    ...config,
    resolve: {
      ...config.resolve,
      alias: {
        ...(config.resolve?.alias ?? {}),
        "@": path.join(projectRoot, "src"),
      },
    },
  }),
});

console.log("[bundle-remotion] Done!");
