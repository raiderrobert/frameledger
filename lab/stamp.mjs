import { createHash } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
const stamp = "node_modules/.frameledger-preview";
function digest() {
  const hash = createHash("sha256");
  const files = ["vite.config.js", "pnpm-lock.yaml", "package.json"];
  for (const dir of ["build", "lab", "src"])
    for (const f of readdirSync(dir, { recursive: true, withFileTypes: true }))
      if (f.isFile()) files.push(f.parentPath + "/" + f.name);
  for (const file of files.sort()) hash.update(file).update(readFileSync(file));
  return hash.digest("hex");
}
export function verifyPreview() {
  if (readFileSync(stamp, "utf8") !== digest())
    throw Error("Preview is stale. Run pnpm proof before comparing modes.");
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  writeFileSync(stamp, digest());
