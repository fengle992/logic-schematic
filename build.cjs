const fs = require("node:fs"),
  path = require("node:path");
const dir = "dist/logic-schematic/";
const result = require("esbuild").buildSync({
  entryPoints: ["community.js"],
  bundle: true,
  platform: "node",
  target: "node18",
  external: ["obsidian"],
  format: "cjs",
  outfile: dir + "main.js",
  metafile: true,
  legalComments: "eof",
  minifyWhitespace: true, minifySyntax:true,
  drop: ["debugger"],
  pure: ["console.log", "console.debug", "console.trace", "console.info"],
  define: { "process.env.NODE_ENV": '"production"' },
});
const packages = new Set();
for (const file of Object.keys(result.metafile.inputs)) {
  const parts = file.split("/");
  if (parts[0] === "node_modules")
    packages.add(parts.slice(1, parts[1].startsWith("@") ? 3 : 2).join("/"));
}
const notices = [...packages].sort().map((name) => {
  const folder = path.join("node_modules", name);
  const license = fs
    .readdirSync(folder)
    .find((file) => /^licen[cs]e(\.txt|\.md)?$/i.test(file));
  if (!license) throw Error("Missing license: " + name);
  return name + "\n" + fs.readFileSync(path.join(folder, license), "utf8");
});
fs.writeFileSync(dir + "THIRD-PARTY-NOTICES.txt", notices.join("\n\n"));

for (const file of ["manifest.json", "styles.css"])
  fs.copyFileSync(file, dir + file);

fs.copyFileSync("LICENSE", dir + "LICENSE");
fs.appendFileSync(
  dir + "main.js",
  "\n/*\n" + notices.join("\n\n").replaceAll("*/", "* /") + "\n*/\n",
);

