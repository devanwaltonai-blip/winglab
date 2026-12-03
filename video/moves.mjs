// The things a person does in Winglab+, as steps the recordings share.
import { sleep } from "./studio.mjs";

const HOLD_READY = `document.querySelector(".hold-button") && !document.querySelector(".hold-button").disabled && document.querySelector(".hold-button").textContent.includes("Hold")`;

/**
 * Makes take(name, act): records one scene of a plan. Inside `act`,
 * `at(t)` waits for a moment of the finished scene, in seconds.
 */
export function takes(s, plan) {
  return async function take(name, act) {
    const { length, squeeze } = plan[name];
    const rec = await s.record(name);
    const at = async (t) => {
      const wait = t - rec.seconds();
      if (wait > 0) await sleep(wait * 1000);
    };
    await act(at, rec);
    const over = rec.seconds() - length;
    if (over > 0.05 && !squeeze) console.log(`  ${name}: the action ran ${over.toFixed(2)} s past the end of the scene`);
    await at(length + 0.15);
    const info = await rec.stop();
    console.log(`  ${name}: ${info.frames} frames in ${info.length.toFixed(1)} s`);
  };
}

export function moves(s) {
  const m = {
    /** What the stand-in camera is looking at: "go", "turn" or "none". */
    show: (kind) => s.evaluate(`__camera.show(${JSON.stringify(kind)})`),

    /** The Webcam button of the n-th class on the Teach page. */
    webcamTile: (n) =>
      `js:document.querySelectorAll('.sample-card')[${n}].querySelector('.sample-tile')`,

    /** Opens a class's recorder and waits until it can record. */
    async openRecorder(n, options) {
      await s.click(m.webcamTile(n), options);
      await s.until(HOLD_READY, 30);
    },

    /** Holds "Hold to record" for a while. */
    async hold(ms, options) {
      await s.moveTo(".hold-button", options);
      await sleep(150);
      await s.down();
      await sleep(ms);
      await s.up();
    },

    async train() {
      await s.click("text:Train model");
      await s.until(`document.querySelector(".verdict")`, 90);
    },

    /** Goes to one of the three pages: code, vision or teach. */
    async page(name) {
      const n = ["code", "vision", "teach"].indexOf(name);
      await s.click(`js:document.querySelectorAll(".page-tabs button")[${n}]`, { ms: 250 });
    },

    /** Chooses a block family in the library: flight, logic, vision, hands, sensors. */
    async library(name, options = {}) {
      await s.click(
        `js:[...document.querySelectorAll("button.${name}")].find((e) => !e.classList.contains("palette-block"))`,
        { ms: 300, ...options },
      );
    },

    paletteBlock: (label) =>
      `js:[...document.querySelectorAll(".palette-block")].find((e) => e.textContent.trim().startsWith(${JSON.stringify(label)}))`,

    codeBlock: (text, n = 0) =>
      `js:[...document.querySelectorAll(".code-block")].filter((e) => e.textContent.includes(${JSON.stringify(text)}))[${n}]`,

    /**
     * Drags a block out of the library and drops it into the program.
     * `index` counts the places in the main stack: 1 is straight after the
     * first block.
     */
    async addBlock(label, index, { reach, pause = 160, drag = 800, settle = 280, after = 350 } = {}) {
      await s.moveTo(m.paletteBlock(label), { dx: 0.3, ms: reach });
      await sleep(pause);
      await s.down();
      await sleep(130);
      const here = await s.find(m.paletteBlock(label), { dx: 0.3 });
      await s.glide(here.x + 16, here.y + 8, 110);
      const slot = await s.evaluate(
        `(() => { const slots = [...document.querySelectorAll("[data-snap]")].map((e) => ({ t: JSON.parse(e.dataset.snap), r: e.getBoundingClientRect() })); const hit = slots.find((x) => x.t.index === ${index} && !x.t.parent && x.t.stack === "run"); return hit ? { x: hit.r.left + 46, y: hit.r.top + hit.r.height / 2 + 32 } : null; })()`,
      );
      if (!slot) throw Error(`There is no place ${index} in the program for ${label}.`);
      await s.glide(slot.x, slot.y, drag);
      await sleep(settle);
      await s.up();
      await sleep(after);
    },

    /** Removes a block (and anything inside it) with the Delete key. */
    async deleteBlock(text) {
      await s.click(`${m.codeBlock(text)}.querySelector("svg")`, { ms: 250 });
      await sleep(200);
      await s.key("Delete", "Delete", 46);
      await sleep(400);
    },

    /** Sets a block's number, the way typing in it and leaving would. */
    async setNumber(label, value) {
      await s.evaluate(
        `(() => { const e = document.querySelector('input[aria-label=${JSON.stringify(label)}]'); e.focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(e, ${JSON.stringify(String(value))}); e.dispatchEvent(new Event("input", { bubbles: true })); e.blur(); })()`,
      );
      await sleep(200);
    },

    /** Chooses an entry in the n-th drop-down inside the program. */
    async chooseTarget(n, text) {
      await s.evaluate(
        `(() => { const e = document.querySelectorAll(".code-block select")[${n}]; const v = [...e.options].find((o) => o.textContent === ${JSON.stringify(text)}).value; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set.call(e, v); e.dispatchEvent(new Event("change", { bubbles: true })); })()`,
      );
      await sleep(250);
    },

    /** Clicks empty canvas, so nothing is left selected, and parks the pointer. */
    async park(x = 760, y = 620) {
      await s.glide(x, y, 300);
    },

    /** Records the three starter classes with the stand-in signs, and trains. */
    async teachSigns({ train = true } = {}) {
      for (const [n, kind] of [[0, "go"], [1, "turn"], [2, "none"]]) {
        await m.show(kind);
        await m.openRecorder(n, { ms: 250 });
        await sleep(700);
        await m.hold(2600, { ms: 250 });
        await sleep(300);
      }
      if (train) await m.train();
    },

    programFinished: `document.querySelector(".run-button") && !document.querySelector(".run-button").textContent.includes("Running")`,
  };
  return m;
}
