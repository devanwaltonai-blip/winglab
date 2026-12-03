// Records and cuts "Meet Winglab+", the feature tour.
//
//   node video/tour.mjs            record every scene, then cut the video
//   node video/tour.mjs cut        cut again from the takes already recorded
//   node video/tour.mjs teach cut  record one scene again, then cut
//
// The words are video/audio/tour.mp3 (see README.md in this folder). Each scene is acted
// out in the real app to the length of its words.
import fs from "node:fs";
import path from "node:path";
import { open, sleep, here, root, workDir } from "./studio.mjs";
import { narration, clip, assemble, loop, still, LEAD, TAIL } from "./film.mjs";
import { moves, takes } from "./moves.mjs";

const AUDIO = path.join(here, "audio", "tour.mp3");
const MEDIA = path.join(root, "docs", "media");
const scenes = narration(AUDIO);
if (scenes.length !== 7) throw Error(`Expected 7 scenes in the narration, found ${scenes.length}.`);
const [INTRO, CODE, TEACH, MODEL, VISION, CONNECT, OUTRO] = scenes;
const TEXT = [
  ["Meet Winglab+!", "The flight studio where students teach a drone to see…", "and then give it wings."],
  ["It all starts with code.", "Snap big, friendly blocks together to plan a flight,", "press Run, and watch it fly in the built-in simulator.", "No drone required!"],
  ["Now for the clever part.", "In Teach, students train their very own image model, just like Teachable Machine.", "Hold to record a few samples for each class, press Train, and seconds later, the model is ready to try."],
  ["Then drop that model straight into a program.", "Hold up the Go sign, and the drone flies forward.", "Show it Turn, and it turns.", "Your students just built a drone that can see!"],
  ["Want a head start?", "Vision comes with ready-made detectors for objects, hand gestures and colors.", "Each one is a single switch away."],
  ["And when the class is ready for the real thing,", "join the Tello’s Wi-Fi, press Connect, and the very same program takes off for real."],
  ["Everything runs right on the laptop.", "No accounts, no internet, and nothing else to install.", "Winglab+ is free for Windows and Mac.", "Download it, and let’s fly!"],
];

/** How long each scene is on screen. */
const length = (scene, extra = 0) => +(LEAD + scene.length + TAIL + extra).toFixed(3);
const CARD = 5.25; // the title card, before the cut to the app
const PLAN = {
  "intro-card": { length: CARD },
  "intro-app": { length: +(length(INTRO) - CARD).toFixed(3) },
  code: { length: length(CODE) },
  // Training takes about eight seconds, most of them with nothing moving,
  // so that wait is shown in under two.
  teach: { length: length(TEACH, 0.4), squeeze: [["train", "trained", 1.7]] },
  model: { length: length(MODEL, 0.5) },
  vision: { length: length(VISION) },
  connect: { length: length(CONNECT) },
  outro: { length: length(OUTRO, 1.0) },
};

const wanted = process.argv.slice(2).filter((a) => a !== "cut");
const cutOnly = process.argv.includes("cut") && wanted.length === 0;
const record = (name) => !cutOnly && (wanted.length === 0 || wanted.includes(name) || (name.startsWith("intro") && wanted.includes("intro")));

if (!cutOnly) {
  const s = await open();
  const m = moves(s);
  const take = takes(s, PLAN);
  const trained = () => s.evaluate(`!!document.querySelector(".output-row")`);

  if (record("intro-card")) {
    await s.goto("/cards/card.html?card=title", 800);
    await take("intro-card", async () => {
      await s.evaluate(`play([0.12, ${LEAD + INTRO.cues[1]}])`);
    });
  }

  if (record("intro-app")) {
    await s.goto("/winglab/?tab=code", 2800);
    await s.evaluate(`__pointer.show(true)`);
    await s.moveTo(".run-button", { ms: 200 });
    await sleep(400);
    await take("intro-app", async (at) => {
      // The drone lifts off on "…give it wings".
      await at(LEAD + INTRO.cues[2] - CARD + 0.1);
      await s.down();
      await sleep(70);
      await s.up();
    });
    await s.until(m.programFinished, 40);
  }

  if (record("code")) {
    await s.goto("/winglab/?tab=code", 2800);
    await s.evaluate(`__pointer.show(true)`);
    await m.park(820, 560);
    await sleep(300);
    await take("code", async (at) => {
      await at(LEAD + CODE.cues[1] - 1.2);
      await m.addBlock("Fly up", 1, { reach: 800, drag: 900 });
      await at(LEAD + CODE.cues[2] - 1.1);
      await s.moveTo(".run-button", { ms: 850 });
      await at(LEAD + CODE.cues[2] + 0.25);
      await s.down();
      await sleep(70);
      await s.up();
    });
    await s.until(m.programFinished, 40);
  }

  if (record("teach")) {
    await s.goto("/winglab/?tab=teach", 2800);
    await s.evaluate(`__pointer.show(true)`);
    // The "nothing there" class is recorded beforehand; the two signs are
    // recorded on camera.
    await m.show("none");
    await m.openRecorder(2, { ms: 250 });
    await sleep(800);
    await m.hold(2600, { ms: 250 });
    await sleep(300);
    await m.show("go");
    await m.openRecorder(0, { ms: 250 });
    await sleep(900);
    await s.evaluate(`document.querySelector(".samples-panel .sample-list, .samples-panel")?.scrollTo?.(0, 0); window.scrollTo(0, 0)`);
    await m.park(560, 300);
    await sleep(400);
    await take("teach", async (at, rec) => {
      await at(1.2);
      await s.moveTo(".hold-button", { ms: 700 });
      await at(2.1);
      await s.down();
      await at(4.2);
      await s.up();
      await at(4.45);
      await m.show("turn");
      await s.click(m.webcamTile(1), { ms: 650, after: 100 });
      await at(6.1);
      await s.moveTo(".hold-button", { ms: 600 });
      await at(6.85);
      await s.down();
      await at(8.95);
      await s.up();
      await at(9.3);
      await s.moveTo("text:Train model", { ms: 750 });
      await at(10.15);
      await s.down();
      await sleep(70);
      await s.up();
      rec.mark("train");
      await s.until(`document.querySelector(".verdict")`, 90);
      rec.mark("trained");
      // Try the model: show it the other sign and watch the bars swap.
      await sleep(1100);
      await m.show("go");
      await sleep(2600);
    });
    await sleep(1200);
  }

  if (record("model")) {
    if (!(await trained())) {
      await s.goto("/winglab/?tab=teach", 2800);
      await m.teachSigns();
    }
    await s.goto("/winglab/?tab=code", 2800);
    await s.evaluate(`__pointer.show(true)`);
    await m.show("none");
    // Everything but the first "wait" block is in place beforehand.
    if (await s.evaluate(`[...document.querySelectorAll(".code-block")].some((e) => e.textContent.includes("Repeat"))`)) {
      await m.deleteBlock("Repeat");
      if (await s.evaluate(`[...document.querySelectorAll(".code-block")].some((e) => e.textContent.includes("Fly up"))`))
        await m.deleteBlock("Fly up");
      await m.addBlock("Fly forward", 1, { reach: 300, drag: 400 });
      await m.library("vision");
      await m.addBlock("Wait for my class", 2, { reach: 300, drag: 400 });
      await m.chooseTarget(0, "Turn");
      await m.library("flight");
      await m.addBlock("Turn right", 3, { reach: 300, drag: 400 });
      await m.addBlock("Fly forward", 4, { reach: 300, drag: 400 });
      await s.evaluate(
        `(() => { for (const e of document.querySelectorAll('input[aria-label="Fly forward value"]')) { e.focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(e, "70"); e.dispatchEvent(new Event("input", { bubbles: true })); e.blur(); } })()`,
      );
    }
    // The camera and the model take a couple of seconds to start the first
    // time. Start them on the Vision page beforehand, so the drone answers
    // the signs as quickly as it does in a lesson that is under way.
    await m.page("vision");
    await sleep(500);
    if (await s.evaluate(`[...document.querySelectorAll("button")].some((e) => e.textContent.trim() === "Turn on camera")`))
      await s.click("text:Turn on camera", { ms: 250 });
    await m.show("go");
    await sleep(2600);
    await m.show("none");
    await sleep(900);
    await m.page("code");
    await sleep(500);
    await s.click(`js:[...document.querySelectorAll("button")].find((e) => e.textContent.trim() === "Simulator")`, { ms: 250 });
    await m.library("vision");
    await m.park(820, 600);
    await sleep(700);
    await take("model", async (at) => {
      await at(0.3);
      await m.addBlock("Wait for my class", 1, { reach: 600, drag: 750, settle: 220, after: 200 });
      await s.moveTo(".run-button", { ms: 700 });
      await at(LEAD + MODEL.cues[1] - 0.7);
      await s.down();
      await sleep(70);
      await s.up();
      await at(LEAD + MODEL.cues[1] + 0.15);
      await m.show("go");
      await at(LEAD + MODEL.cues[2] + 0.1);
      await m.show("turn");
      await s.until(m.programFinished, 40);
      await sleep(900);
      await m.show("none");
    });
  }

  if (record("vision")) {
    await s.goto("/winglab/?tab=vision", 2800);
    await s.evaluate(`__pointer.show(true)`);
    await m.show("go");
    await s.click("text:Turn on camera", { ms: 300 });
    await sleep(1500);
    // The detectors take a while to load the first time. Load them
    // beforehand, then switch them off again for the camera.
    for (const n of [0, 1]) {
      await s.click(`js:document.querySelectorAll(".switch")[${n}]`, { ms: 300 });
      await sleep(800);
      await s.until(`!document.querySelector(".presets-panel, .mode-vision, body").textContent.includes("Loading")`, 120);
      await sleep(1200);
    }
    for (const n of [1, 0]) await s.click(`js:document.querySelectorAll(".switch")[${n}]`, { ms: 300 });
    // Long enough for the "ready" notes to clear.
    await sleep(6000);
    await m.park(1000, 700);
    await sleep(300);
    await take("vision", async (at) => {
      await at(LEAD + VISION.cues[1] + 0.9);
      await s.click(`js:document.querySelectorAll(".switch")[0]`, { ms: 700 });
      await at(LEAD + VISION.cues[1] + 2.7);
      await s.click(`js:document.querySelectorAll(".switch")[1]`, { ms: 500 });
      await at(LEAD + VISION.cues[1] + 4.1);
      await m.show("turn");
      await s.moveTo(`js:document.querySelectorAll(".switch")[2]`, { ms: 600 });
    });
  }

  if (record("connect")) {
    await s.goto("/winglab/?tab=code", 2800);
    await s.evaluate(`__pointer.show(true)`);
    await m.park(900, 520);
    await sleep(300);
    await take("connect", async (at) => {
      await at(0.55);
      await s.click("text:Connect Tello", { ms: 850 });
      await at(LEAD + CONNECT.cues[1] - 0.2);
      await s.moveTo("text:Join its Wi-Fi on this computer", { ms: 800, dx: 0.3 });
      await at(LEAD + CONNECT.cues[1] + 1.6);
      await s.moveTo("text:Connect", { ms: 700 });
    });
    await s.key("Escape", "Escape", 27);
  }

  if (record("outro")) {
    await s.goto("/cards/card.html?card=outro", 800);
    await take("outro", async () => {
      const c = OUTRO.cues;
      await s.evaluate(
        `play([${LEAD + c[0]}, ${LEAD + c[1]}, ${LEAD + c[1] + 1.0}, ${LEAD + c[1] + 2.0}, ${LEAD + c[2]}, ${LEAD + c[3]}])`,
      );
    });
  }
  if (s.errors.length) console.log("Page errors:", s.errors);
  await s.close();
}

// ---- Cut ----
fs.mkdirSync(MEDIA, { recursive: true });
const clips = {};
for (const [name, plan] of Object.entries(PLAN)) {
  clips[name] = path.join(workDir, "clips", `tour-${name}.mp4`);
  clip(name, clips[name], plan);
}
const parts = [
  { scene: INTRO, clips: [clips["intro-card"], clips["intro-app"]] },
  { scene: CODE, clips: [clips.code] },
  { scene: TEACH, clips: [clips.teach] },
  { scene: MODEL, clips: [clips.model] },
  { scene: VISION, clips: [clips.vision] },
  { scene: CONNECT, clips: [clips.connect] },
  { scene: OUTRO, clips: [clips.outro] },
];
const lengths = [
  PLAN["intro-card"].length + PLAN["intro-app"].length,
  PLAN.code.length,
  PLAN.teach.length,
  PLAN.model.length,
  PLAN.vision.length,
  PLAN.connect.length,
  PLAN.outro.length,
];
const out = path.join(MEDIA, "tour.mp4");
const total = assemble({ parts, audio: AUDIO, out, lengths, texts: TEXT });
still(clips.model, path.join(MEDIA, "tour-poster.jpg"), PLAN.model.length - 4.2);
// Short silent loops for the feature sections of the page.
loop(clips.code, path.join(MEDIA, "loop-code.mp4"), { from: 0.6, length: PLAN.code.length - 0.7 });
loop(clips.teach, path.join(MEDIA, "loop-teach.mp4"), { from: 0.3, length: PLAN.teach.length - 0.4 });
loop(clips.model, path.join(MEDIA, "loop-model.mp4"), { from: 0.3, length: PLAN.model.length - 0.4 });
loop(clips.vision, path.join(MEDIA, "loop-vision.mp4"), { from: 0.3, length: PLAN.vision.length - 0.4 });
loop(clips.connect, path.join(MEDIA, "loop-connect.mp4"), { from: 0.3, length: PLAN.connect.length - 0.4 });
// What each loop shows before it starts to play.
for (const [name, at] of [["code", 7.2], ["teach", 14.3], ["model", 9.0], ["vision", 6.6], ["connect", 4.2]])
  still(path.join(MEDIA, `loop-${name}.mp4`), path.join(MEDIA, `loop-${name}.jpg`), at, 1280);
for (const f of fs.readdirSync(MEDIA))
  console.log(`docs/media/${f}  ${(fs.statSync(path.join(MEDIA, f)).size / 1e6).toFixed(2)} MB`);
console.log(`tour.mp4 runs ${total.toFixed(1)} s`);
