import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const projectRoot = resolve(fileURLToPath(new URL("..", import.meta.url)));
const workerPath = resolve(projectRoot, "dist/server/index.js");
const configPath = resolve(projectRoot, "dist/wrangler.toml");

const [source, config] = await Promise.all([
  readFile(workerPath, "utf8"),
  readFile(configPath, "utf8"),
]);

// The deploy config must carry the R2 binding and the Supabase vars.
assert.match(
  config,
  /binding\s*=\s*"BUCKET"/,
  "wrangler.toml must bind R2 as BUCKET",
);
for (const name of ["OWNER_EMAIL", "SUPABASE_URL", "SUPABASE_ANON_KEY"])
  assert.ok(config.includes(name), `wrangler.toml must declare ${name}`);

// Identity comes from Supabase-issued JWTs only: no gateway identity
// headers and no ChatGPT sign-in surface may remain in the bundle.
assert.ok(
  !source.includes("oai-authenticated"),
  "bundle must not read gateway identity headers",
);
assert.ok(
  !source.includes("signin-with-chatgpt"),
  "bundle must not reference ChatGPT sign-in",
);
assert.ok(
  source.includes("/auth/v1/.well-known/jwks.json"),
  "bundle must verify tokens against the Supabase JWKS",
);

// A data URL forces ESM parsing even though the generated output has no package.json.
const moduleUrl = `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
const workerModule = await import(moduleUrl);
assert.equal(
  typeof workerModule.default?.fetch,
  "function",
  `${pathToFileURL(workerPath)} must export default.fetch`,
);

console.log(
  "Worker bundle is valid ESM, exports default.fetch, binds BUCKET, and authenticates with Supabase JWTs only",
);
