import { readFile, writeFile, mkdir, copyFile } from "node:fs/promises";
const contents = async (path) => readFile(path, "utf8");
await mkdir("dist/.openai", { recursive: true });
await mkdir("dist/server", { recursive: true });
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
  JS: "src/office.js",
  CSS: "src/office.css",
  HTML: "src/index.html",
  CATALOG: "../catalog.json",
})) {
  const value = await contents(path);
  source +=
    "const " +
    key +
    " = " +
    JSON.stringify(key === "CATALOG" ? JSON.parse(value) : value) +
    ";\n";
}
await writeFile(
  "dist/server/index.js",
  source + (await contents("src/server.js")),
);
await copyFile(".openai/hosting.json", "dist/.openai/hosting.json");
