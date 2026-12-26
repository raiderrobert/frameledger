import { frameledger } from "frameledger/vite";
import config from "./lab/config.js";
import { sveltekit } from "@sveltejs/kit/vite";
import { appendFileSync, readFileSync } from "node:fs";
const inject = {
  name: "local-display",
  apply: "serve",
  enforce: "pre",
  transform(code, id) {
    if (id.endsWith("/lab/routes/+layout.svelte"))
      return code.replace(
        "<script>",
        () => "<script>" + readFileSync("lab/mount.js", "utf8"),
      );
  },
};
const audit = {
  name: "module-audit",
  apply: "build",
  generateBundle(_, bundle) {
    for (const chunk of Object.values(bundle))
      if (chunk.type === "chunk") {
        for (const id of Object.keys(chunk.modules)) {
          if (
            id.includes("/node_modules/frameledger/") ||
            id.startsWith(process.cwd() + "/dist/") ||
            id.startsWith(process.cwd() + "/src/")
          )
            throw Error("unexpected module");
          if (process.env.GRAPH)
            appendFileSync(
              process.env.GRAPH,
              JSON.stringify([
                chunk.fileName,
                id.replaceAll(process.cwd(), "."),
              ]) + "\n",
            );
        }
      }
  },
};
export default {
  plugins: [
    ...(process.env.BASELINE
      ? []
      : [
          process.env.CONSUMER
            ? frameledger({
                layout: "lab/routes/+layout.svelte",
                options: "./lab/options.js",
              })
            : inject,
        ]),
    sveltekit(config.kit),
    audit,
  ],
  build: { sourcemap: true },
  server: { host: "127.0.0.1" },
};
