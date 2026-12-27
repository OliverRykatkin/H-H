/** Paketerar servern till dist/: en fil per startsätt, med mandatkoden från web/ inbakad. */
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const dir = (p) => fileURLToPath(new URL(p, import.meta.url));

await build({
  entryPoints: [dir("src/http.ts"), dir("src/stdio.ts")],
  outdir: dir("dist"),
  outExtension: { ".js": ".mjs" },
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node20",
  alias: { "@contracts": dir("../contracts/ts"), "@web": dir("../web/src/lib") },
  // Några beroenden är CommonJS och behöver require i ESM-paketet.
  banner: { js: 'import { createRequire as __cr } from "node:module"; const require = __cr(import.meta.url);' },
  logLevel: "info",
});
