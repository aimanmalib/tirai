// Bundle the server into one file (dist-server/main.js) so the run image needs no node_modules.
import { build } from "esbuild";
await build({
  entryPoints: ["src/server/main.ts"], bundle: true, platform: "node", target: "node22", format: "esm",
  outfile: "dist-server/main.js", sourcemap: false, logLevel: "warning",
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
});
console.log("dist-server/main.js");
