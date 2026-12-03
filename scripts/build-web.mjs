// Builds what the app serves, from the Winglab+ source in src/winglab:
//   web/winglab/   the page, plus its vision models and detector files
//   bridge/        the drone bridge
//
//   npm run sync
//
// Nothing in web/ or bridge/ is edited by hand; both are rebuilt from
// src/winglab every time.
import { build } from "esbuild";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const winglab = path.join(root, "src", "winglab");
const site = path.join(root, "web", "winglab");
const bridge = path.join(root, "bridge");

async function exists(file) {
  return fs.access(file).then(
    () => true,
    () => false,
  );
}
if (!(await exists(path.join(winglab, "web", "main.tsx"))))
  throw Error("src/winglab is missing. This folder is not a complete copy.");
if (!(await exists(path.join(root, "node_modules", "react"))))
  throw Error('Run "npm install" first: the page is built from those packages.');

const started = Date.now();
await fs.rm(site, { recursive: true, force: true });
await fs.rm(bridge, { recursive: true, force: true });
await fs.mkdir(site, { recursive: true });

// Models, detector files, the page shell and its icon.
await fs.cp(path.join(winglab, "public"), site, { recursive: true });

// The page itself. The entry-point order keeps a single TensorFlow engine.
await build({
  absWorkingDir: root,
  entryPoints: { app: path.join(winglab, "web", "main.tsx") },
  bundle: true,
  format: "esm",
  platform: "browser",
  mainFields: ["browser", "module", "main"],
  target: ["es2022"],
  jsx: "automatic",
  loader: {
    ".woff2": "file",
    ".woff": "file",
    ".ttf": "file",
    ".png": "file",
    ".jpg": "file",
  },
  outdir: site,
  assetNames: "bundle/[name]-[hash]",
  minify: true,
  sourcemap: false,
  legalComments: "none",
  logLevel: "warning",
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
});

await fs.cp(path.join(winglab, "bridge"), bridge, { recursive: true });

let bytes = 0;
for (const entry of await fs.readdir(site, {
  recursive: true,
  withFileTypes: true,
}))
  if (entry.isFile())
    bytes += (await fs.stat(path.join(entry.parentPath, entry.name))).size;
await fs.writeFile(
  path.join(root, "web", "build-info.json"),
  JSON.stringify(
    { builtAt: new Date().toISOString(), megabytes: Math.round(bytes / 1e6) },
    null,
    2,
  ) + "\n",
);
console.log(
  `Winglab built: ${Math.round(bytes / 1e6)} MB in ${((Date.now() - started) / 1000).toFixed(1)} s.`,
);
