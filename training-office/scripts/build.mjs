import { readFile, writeFile, mkdir, rm } from "node:fs/promises";
const contents = async (path) => readFile(path, "utf8");
await mkdir("dist/server", { recursive: true });
// The ChatGPT Sites artifact is gone: this is a plain Cloudflare Worker.
await rm("dist/.openai", { recursive: true, force: true });
let kit = [];
try {
  kit = JSON.parse(await contents("private-materials/index.json"));
} catch (e) {
  if (e.code !== "ENOENT") throw e;
}
for (const m of kit)
  if (m.filename)
    m.data = (await readFile("private-materials/" + m.filename)).toString(
      "base64",
    );
let source = "const PACK = " + JSON.stringify(kit) + ";\n";
for (const [key, path] of Object.entries({
  CLASSROOM_RUNNER: "src/operate-runner.py",
  JS: "src/office.js",
  CSS: "src/office.css",
  HTML: "src/index.html",
  JANUARY: "../vacaville.json",
  CATALOG: "../catalog.json",
})) {
  const value = await contents(path);
  source +=
    "const " +
    key +
    " = " +
    JSON.stringify(["JANUARY", "CATALOG"].includes(key) ? JSON.parse(value) : value) +
    ";\n";
}
await writeFile(
  "dist/server/index.js",
  source + (await contents("src/january.js")) + "\n" + (await contents("src/device-ticket.js")) + "\n" + (await contents("src/sponsored.js")) + "\n" + (await contents("src/classroom.js")) + "\n" + (await contents("src/server.js")),
);
await writeFile(
  "dist/wrangler.toml",
  `# MasterCallers Training Office - Cloudflare Worker deploy config.
# Deploy from the training-office directory:
#   npm run build && npx wrangler deploy -c dist/wrangler.toml
# (or upload server/index.js in the Cloudflare dashboard with the same
# binding and vars).
name = "mastercallers-training-office"
main = "server/index.js"
compatibility_date = "2025-01-01"

# Records and uploaded materials live in this private R2 bucket.
# Set bucket_name to the bucket in your account before deploying.
[[r2_buckets]]
binding = "BUCKET"
bucket_name = "mastercallers-training-office"

[vars]
OWNER_EMAIL = "terrence@mastercallers.ai"
SUPABASE_URL = "https://gtkjmtzgndzefdfbetxq.supabase.co"
# Public client key for the MasterCallers Supabase project; fill in at
# deploy time (Supabase dashboard -> Project Settings -> API -> anon key).
# It is a public key, but it is supplied per deployment, never committed.
SUPABASE_ANON_KEY = ""

# Secrets (set with: npx wrangler secret put <NAME> -c dist/wrangler.toml):
#   RESEND_API_KEY - enables staff-triggered email delivery
#   MAIL_FROM      - verified sender for that delivery
`,
);
console.log("Built dist/server/index.js and dist/wrangler.toml");
