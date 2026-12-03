// Refreshes src/winglab from the Experiments project, where Winglab+ is
// written and tested.
//
//   npm run pull
//
// Only needed by whoever maintains Winglab+. Everyone else builds from the
// copy already in src/winglab, so this repository stands by itself.
//
// The Experiments folder is expected next to this one. Point WINGLAB_SOURCE
// somewhere else if it is not.
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = path.resolve(
  root,
  process.env.WINGLAB_SOURCE ?? path.join("..", "Experiments"),
);
const from = path.join(source, "apps", "winglab");
const to = path.join(root, "src", "winglab");
// The page, the code it shares with the bridge, the bridge, and the models.
const PARTS = ["web", "shared", "bridge", "public"];

await fs.access(path.join(from, "web", "main.tsx")).catch(() => {
  throw Error(
    `Winglab was not found in ${source}. Set WINGLAB_SOURCE to the Experiments folder.`,
  );
});

let files = 0;
for (const part of PARTS) {
  await fs.rm(path.join(to, part), { recursive: true, force: true });
  await fs.cp(path.join(from, part), path.join(to, part), { recursive: true });
  for (const entry of await fs.readdir(path.join(to, part), {
    recursive: true,
    withFileTypes: true,
  }))
    if (entry.isFile()) files++;
}
console.log(
  `src/winglab now matches ${from} (${files} files). Run "npm run dev" to try it, then commit.`,
);
