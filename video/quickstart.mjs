// Records and cuts "Quick start for teachers".
//
//   node video/quickstart.mjs             record every scene, then cut
//   node video/quickstart.mjs cut         cut again from the takes on disk
//   node video/quickstart.mjs edit cut    record one scene again, then cut
//
// The words are video/audio/quickstart.mp3 (see README.md in this folder).
// Installing is shown on cards, because it happens outside the app; the
// rest is the real app.
import fs from "node:fs";
import path from "node:path";
import { open, sleep, here, root, workDir } from "./studio.mjs";
import { narration, clip, assemble, still, LEAD, TAIL } from "./film.mjs";
import { moves, takes } from "./moves.mjs";

const AUDIO = path.join(here, "audio", "quickstart.mp3");
const MEDIA = path.join(root, "docs", "media");
const scenes = narration(AUDIO);
if (scenes.length !== 7) throw Error(`Expected 7 scenes in the narration, found ${scenes.length}.`);
const [HELLO, WINDOWS, MAC, FIRST, CONNECT, REAL, DONE] = scenes;
const TEXT = [
  ["Hi, teachers!", "Here’s how to get Winglab+ ready for your class. It only takes a few minutes."],
  ["On Windows, download the zip file, right-click it, and choose Extract All.", "Open the new folder, and double-click Winglab.", "It will offer to add a shortcut to your desktop, so next time, it’s one click away."],
  ["On a Mac, open the disk image, and drag Winglab into Applications.", "The first time you open it, macOS asks you to confirm.", "Open System Settings, go to Privacy & Security, and choose Open Anyway.", "You only do that once."],
  ["Winglab opens with a starter program, so there’s something to fly right away.", "Press Run, and watch it in the simulator.", "Then let students change a number, add a block, and run it again.", "Every idea gets tested safely on screen first."],
  ["Ready for a real flight?", "Turn on the Tello, and set it on the floor with plenty of clear space.", "On the laptop, join the Wi-Fi network that starts with Tello.", "Then press Connect Tello.", "If your computer asks about its firewall, choose Allow."],
  ["Once it’s connected, choose Real Tello next to the Run button, and press Run.", "If anything looks wrong, press Stop, or the Escape key, and the drone lands."],
  ["And that’s it. You’re cleared for takeoff!"],
];

const length = (scene, extra = 0) => +(LEAD + scene.length + TAIL + extra).toFixed(3);
// The first-flight scene is two takes: the first run, then a cut to the
// changes and the second run.
const RUN = 7.5;
const PLAN = {
  "qs-hello": { length: length(HELLO) },
  "qs-windows": { length: length(WINDOWS) },
  "qs-mac": { length: length(MAC) },
  "qs-run": { length: RUN },
  "qs-edit": { length: +(length(FIRST) - RUN).toFixed(3) },
  "qs-connect": { length: length(CONNECT) },
  "qs-real": { length: length(REAL) },
  "qs-done": { length: length(DONE, 1.2) },
};

const asked = process.argv.slice(2).filter((a) => a !== "cut");
const cutOnly = process.argv.includes("cut") && asked.length === 0;
const record = (name) => !cutOnly && (asked.length === 0 || asked.includes(name.replace("qs-", "")));

if (!cutOnly) {
  const s = await open();
  const m = moves(s);
  const take = takes(s, PLAN);
  /** A card whose pieces appear at the given moments of the scene. */
  async function card(name, id, times) {
    await s.goto(`/cards/card.html?card=${id}`, 800);
    await take(name, async () => {
      await s.evaluate(`play(${JSON.stringify(times)})`);
    });
  }

  if (record("qs-hello")) await card("qs-hello", "qs-title", [0.12, LEAD + HELLO.cues[1] + 2.7]);

  if (record("qs-windows")) {
    const c = WINDOWS.cues;
    await card("qs-windows", "windows", [0.12, LEAD + 3.1, LEAD + c[1], LEAD + c[2]]);
  }

  if (record("qs-mac")) {
    const c = MAC.cues;
    await card("qs-mac", "mac", [0.12, LEAD + 2.6, LEAD + c[1], LEAD + c[2]]);
  }

  if (record("qs-run")) {
    await s.goto("/winglab/?tab=code", 2800);
    await s.evaluate(`__pointer.show(true)`);
    await m.park(900, 600);
    await sleep(300);
    await take("qs-run", async (at) => {
      // A look down the starter program, then Run.
      await at(1.1);
      await s.moveTo(m.codeBlock("Take off"), { ms: 800, dx: 0.6 });
      await at(2.4);
      await s.moveTo(m.codeBlock("Turn right"), { ms: 700, dx: 0.8 });
      await at(3.5);
      await s.moveTo(m.codeBlock("Land"), { ms: 600, dx: 0.6 });
      await at(LEAD + FIRST.cues[1] - 0.75);
      await s.moveTo(".run-button", { ms: 750 });
      await at(LEAD + FIRST.cues[1] + 0.15);
      await s.down();
      await sleep(70);
      await s.up();
    });
    await s.until(m.programFinished, 40);
  }

  if (record("qs-edit")) {
    // Picks up after the first flight has landed.
    await s.goto("/winglab/?tab=code", 2800);
    await s.evaluate(`__pointer.show(true)`);
    await s.click(".run-button", { ms: 200 });
    await sleep(1500);
    await s.until(m.programFinished, 40);
    await m.park(860, 600);
    await sleep(900);
    await take("qs-edit", async (at) => {
      // "…change a number": the distance of Fly forward, 50 to 80.
      await at(0.1);
      await s.click(`input[aria-label="Fly forward value"]`, { ms: 450, after: 40 });
      await s.evaluate(`document.activeElement.select()`);
      await sleep(120);
      await s.type("80", 110);
      await sleep(150);
      await s.evaluate(`document.activeElement.blur()`);
      // "…add a block": Fly up, straight after Take off.
      await m.addBlock("Fly up", 1, { reach: 420, pause: 100, drag: 600, settle: 160, after: 100 });
      // "…and run it again."
      await s.moveTo(".run-button", { ms: 480 });
      await sleep(80);
      await s.down();
      await sleep(70);
      await s.up();
    });
    await s.until(m.programFinished, 40);
  }

  if (record("qs-connect")) {
    await s.goto("/winglab/?tab=code", 2800);
    await s.evaluate(`__pointer.show(true)`);
    await m.park(1100, 420);
    await sleep(300);
    await take("qs-connect", async (at) => {
      const c = CONNECT.cues;
      await at(0.55);
      await s.click("text:Connect Tello", { ms: 800 });
      await at(LEAD + c[1] + 0.15);
      await s.moveTo("text:Turn on your Tello", { ms: 700, dx: 0.35 });
      await at(LEAD + c[2] + 0.1);
      await s.moveTo("text:Join its Wi-Fi on this computer", { ms: 600, dx: 0.35 });
      await at(LEAD + c[2] + 2.0);
      await s.moveTo("text:Open Wi-Fi settings", { ms: 500 });
      await at(LEAD + c[3] + 0.3);
      await s.moveTo("text:Connect", { ms: 700 });
      await at(LEAD + c[4] + 0.5);
      await s.moveTo(
        `js:[...document.querySelectorAll("p, small, span, div")].find((e) => e.children.length === 0 && e.textContent.includes("firewall"))`,
        { ms: 700, dx: 0.5, dy: 0.5 },
      );
    });
    await s.key("Escape", "Escape", 27);
  }

  if (record("qs-real")) {
    const c = REAL.cues;
    await card("qs-real", "real", [0.12, LEAD + 1.6, LEAD + 4.0, LEAD + c[1] + 1.0]);
  }

  if (record("qs-done")) await card("qs-done", "done", [0.12, LEAD + 1.3]);

  if (s.errors.length) console.log("Page errors:", s.errors);
  await s.close();
}

// ---- Cut ----
fs.mkdirSync(MEDIA, { recursive: true });
const clips = {};
for (const [name, plan] of Object.entries(PLAN)) {
  clips[name] = path.join(workDir, "clips", `${name}.mp4`);
  clip(name, clips[name], plan);
}
const parts = [
  { scene: HELLO, clips: [clips["qs-hello"]] },
  { scene: WINDOWS, clips: [clips["qs-windows"]] },
  { scene: MAC, clips: [clips["qs-mac"]] },
  { scene: FIRST, clips: [clips["qs-run"], clips["qs-edit"]] },
  { scene: CONNECT, clips: [clips["qs-connect"]] },
  { scene: REAL, clips: [clips["qs-real"]] },
  { scene: DONE, clips: [clips["qs-done"]] },
];
const lengths = [
  PLAN["qs-hello"].length,
  PLAN["qs-windows"].length,
  PLAN["qs-mac"].length,
  PLAN["qs-run"].length + PLAN["qs-edit"].length,
  PLAN["qs-connect"].length,
  PLAN["qs-real"].length,
  PLAN["qs-done"].length,
];
const out = path.join(MEDIA, "quickstart.mp4");
const total = assemble({ parts, audio: AUDIO, out, lengths, texts: TEXT });
still(clips["qs-hello"], path.join(MEDIA, "quickstart-poster.jpg"), PLAN["qs-hello"].length - 0.8);
for (const f of fs.readdirSync(MEDIA).filter((f) => f.startsWith("quickstart")))
  console.log(`docs/media/${f}  ${(fs.statSync(path.join(MEDIA, f)).size / 1e6).toFixed(2)} MB`);
console.log(`quickstart.mp4 runs ${total.toFixed(1)} s`);
