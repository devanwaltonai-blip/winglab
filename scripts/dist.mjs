// Packages Winglab+ for the computer this is run on.
//
//   On Windows:  npm run dist            release/Winglab-Windows.zip
//                                        Unzip anywhere and open Winglab.exe.
//                npm run installer       also builds a setup program (see the
//                                        README: an unsigned one is blocked on
//                                        many PCs).
//   On a Mac:    npm run dist            release/Winglab-Mac-AppleChip.dmg on a
//                                        Mac with an Apple chip, or
//                                        release/Winglab-Mac-Intel.dmg on an
//                                        Intel Mac.
//
// A Mac app can only be built on a Mac, and a Windows one on Windows. The
// downloads on the website are built this way by GitHub's own Windows and Mac
// computers (.github/workflows/build.yml).
//
// The heavy intermediate files are built outside this folder (it may live in
// OneDrive, which would try to sync several hundred megabytes of them). Only
// the finished download is copied into release/.
import { build, Platform, Arch } from "electron-builder";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const mac = process.platform === "darwin";
if (!mac && process.platform !== "win32")
  throw Error("Winglab+ is packaged for Windows and macOS only.");
const installer = process.argv.includes("installer");
// The video decoder inside the app is the one npm installed for this
// computer's chip, so the app is packaged for that chip too.
const arch = process.arch === "arm64" ? "arm64" : "x64";
if (!mac && arch !== "x64")
  throw Error("The Windows download is built on an ordinary (x64) PC.");

const work = mac
  ? path.join(os.homedir(), "Library", "Caches", "winglab-desktop-build")
  : path.join(process.env.LOCALAPPDATA ?? os.tmpdir(), "winglab-desktop-build");
const release = path.join(root, "release");
/** What each finished file is called on the download page. */
const NAMES = [
  [/-win-x64\.zip$/i, "Winglab-Windows.zip"],
  [/-mac-arm64\.dmg$/i, "Winglab-Mac-AppleChip.dmg"],
  [/-mac-x64\.dmg$/i, "Winglab-Mac-Intel.dmg"],
  [/Setup.*\.exe$/i, "Winglab-Windows-Setup.exe"],
];

for (const needed of [
  "web/winglab/index.html",
  "bridge/index.mjs",
  mac ? "build/icon-mac.png" : "build/icon.ico",
])
  await fs.access(path.join(root, needed)).catch(() => {
    throw Error(
      `${needed} is missing. Run "npm run sync" (and "npm run icon" once) first.`,
    );
  });

await fs.rm(work, { recursive: true, force: true });
const made = await build({
  projectDir: root,
  // Packaging only. The release is published by the workflow, once every
  // download has passed its checks.
  publish: "never",
  targets: mac
    ? Platform.MAC.createTarget(["dmg"], Arch[arch])
    : Platform.WINDOWS.createTarget(
        installer ? ["zip", "nsis"] : ["zip"],
        Arch.x64,
      ),
  config: {
    directories: { output: work, buildResources: "build" },
    publish: null,
  },
});

await fs.mkdir(release, { recursive: true });
let copied = 0;
for (const file of made) {
  const name = NAMES.find(([pattern]) => pattern.test(file))?.[1];
  if (!name) continue;
  const target = path.join(release, name);
  await fs.copyFile(file, target);
  const { size } = await fs.stat(target);
  console.log(`release/${name}  ${Math.round(size / 1e6)} MB`);
  copied++;
}
if (!copied) throw Error("Nothing was packaged.");
console.log(`The unpacked app, for a quick test, is in ${work}`);
