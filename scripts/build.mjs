// Compiles src twice: ES modules to dist/esm, CommonJS to dist/cjs.
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const tsc = createRequire(import.meta.url).resolve("typescript/bin/tsc");
const run = (...args) => execFileSync(process.execPath, [tsc, ...args], { cwd: root, stdio: "inherit" });

rmSync(join(root, "dist"), { recursive: true, force: true });
run("-p", ".");

// tsc takes the module format from the nearest package.json, so the CommonJS
// build compiles a copy of src that sits next to its own package.json.
const temp = mkdtempSync(join(root, ".cjs-"));
try {
  cpSync(join(root, "src"), join(temp, "src"), { recursive: true });
  writeFileSync(join(temp, "package.json"), '{ "type": "commonjs" }\n');
  writeFileSync(
    join(temp, "tsconfig.json"),
    JSON.stringify({
      extends: "../tsconfig.json",
      compilerOptions: { rootDir: "src", outDir: "../dist/cjs" },
      include: ["src"],
    }),
  );
  run("-p", temp);
} finally {
  rmSync(temp, { recursive: true, force: true });
}
writeFileSync(join(root, "dist/cjs/package.json"), '{ "type": "commonjs" }\n');
