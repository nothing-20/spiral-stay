import { build } from "esbuild";
import { readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";

const testDir = join(process.cwd(), "tests");
const outDir = join(process.cwd(), ".test-dist");

rmSync(outDir, { recursive: true, force: true });

const testFiles = readdirSync(testDir)
  .filter((f) => f.endsWith(".test.ts"))
  .map((f) => join(testDir, f));

if (testFiles.length === 0) {
  console.error("No test files found in tests/");
  process.exit(1);
}

await build({
  entryPoints: [join(testDir, "testEnv.ts"), ...testFiles],
  outdir: outDir,
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  sourcemap: "inline",
  packages: "external",
  define: {
    "import.meta.env": JSON.stringify({}),
  },
});

const preloadUrl = pathToFileURL(join(outDir, "testEnv.js")).href;
const builtFiles = readdirSync(outDir)
  .filter((f) => f.endsWith(".test.js"))
  .map((f) => join(outDir, f));

const result = spawnSync(process.execPath, ["--import", preloadUrl, "--test", ...builtFiles], {
  stdio: "inherit",
});

rmSync(outDir, { recursive: true, force: true });
process.exit(result.status ?? 1);
