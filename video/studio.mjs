// A small recording studio for the Winglab+ videos.
//
// It opens the real Winglab+ page (the one "npm run sync" builds) in Chrome
// with no window, drives it with real mouse and keyboard events, and records
// what the page draws. Nothing in the picture is mocked up except two things
// a recording cannot have: a mouse pointer (drawn on top, because a page
// recording has none) and a camera (see camera.js).
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const here = path.dirname(fileURLToPath(import.meta.url));
export const root = path.resolve(here, "..");
export const workDir = path.join(here, "work");
const SITE = path.join(root, "web", "winglab");
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".wasm": "application/wasm",
};
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function findChrome() {
  const candidates = [
    process.env.CHROME,
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ].filter(Boolean);
  const found = candidates.find((file) => fs.existsSync(file));
  if (!found) throw Error("Chrome was not found. Set CHROME to its path.");
  return found;
}

/** Serves the built page, and the title cards, to this computer only. */
function serve() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const url = new URL(req.url ?? "/", "http://localhost");
      if (url.pathname.startsWith("/api/winglab/bridge/")) {
        // There is no drone in the studio.
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ready: false, starting: false, error: "" }));
        return;
      }
      let file;
      if (url.pathname.startsWith("/winglab/"))
        file = path.join(
          SITE,
          decodeURIComponent(url.pathname.slice(9)) || "index.html",
        );
      else if (url.pathname.startsWith("/cards/"))
        file = path.join(here, "cards", decodeURIComponent(url.pathname.slice(7)));
      else if (url.pathname.startsWith("/build/"))
        file = path.join(root, "build", decodeURIComponent(url.pathname.slice(7)));
      if (!file || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
        res.writeHead(404).end("Not found");
        return;
      }
      res.writeHead(200, {
        "Content-Type":
          TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream",
        "Cache-Control": "no-cache",
      });
      fs.createReadStream(file).pipe(res);
    });
    server.listen(0, "127.0.0.1", () =>
      resolve({ server, origin: `http://127.0.0.1:${server.address().port}` }),
    );
  });
}

/**
 * Opens Chrome on a blank page of the given size. `scale` is how many picture
 * pixels each page pixel gets: 1440 x 810 at 4/3 records as 1920 x 1080.
 */
export async function open({ width = 1440, height = 810, scale = 4 / 3 } = {}) {
  if (!fs.existsSync(path.join(SITE, "index.html")))
    throw Error('Run "npm run sync" first: there is no built page to record.');
  fs.mkdirSync(workDir, { recursive: true });
  const { server, origin } = await serve();
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "winglab-studio-"));
  const port = 9600 + Math.floor(Math.random() * 300);
  const chrome = spawn(
    findChrome(),
    [
      "--headless=new",
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${profile}`,
      `--window-size=${width},${height}`,
      "--hide-scrollbars",
      "--mute-audio",
      "--no-first-run",
      "--no-default-browser-check",
      "--use-fake-ui-for-media-stream",
      "--autoplay-policy=no-user-gesture-required",
      "--enable-gpu",
      "--ignore-gpu-blocklist",
      "about:blank",
    ],
    { stdio: "ignore" },
  );
  let target;
  for (let i = 0; i < 100 && !target; i++) {
    await sleep(150);
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      target = list.find((t) => t.type === "page");
    } catch {}
  }
  if (!target) throw Error("Chrome did not start.");
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve) => socket.addEventListener("open", resolve, { once: true }));
  let next = 0;
  const waiting = new Map();
  const listeners = new Map();
  socket.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);
    if (message.id) {
      const done = waiting.get(message.id);
      waiting.delete(message.id);
      if (!done) return;
      if (message.error) done.reject(Error(`${done.method}: ${message.error.message}`));
      else done.resolve(message.result);
    } else listeners.get(message.method)?.(message.params);
  });
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++next;
      waiting.set(id, { resolve, reject, method });
      socket.send(JSON.stringify({ id, method, params }));
    });
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", {
    width,
    height,
    deviceScaleFactor: scale,
    mobile: false,
  });
  const errors = [];
  listeners.set("Runtime.exceptionThrown", (p) =>
    errors.push(p.exceptionDetails.exception?.description ?? p.exceptionDetails.text),
  );
  // The pointer and the stand-in camera are in place before any page script.
  for (const file of ["pointer.js", "camera.js"])
    await send("Page.addScriptToEvaluateOnNewDocument", {
      source: fs.readFileSync(path.join(here, file), "utf8"),
    });

  let mouse = { x: width / 2, y: height / 2 };
  const studio = {
    origin,
    width,
    height,
    errors,
    send,
    async goto(pathname, settle = 1200) {
      const loaded = new Promise((resolve) =>
        listeners.set("Page.loadEventFired", resolve),
      );
      await send("Page.navigate", { url: origin + pathname });
      await loaded;
      await sleep(settle);
      // Put the pointer where the last page left it.
      await send("Input.dispatchMouseEvent", { type: "mouseMoved", ...mouse });
    },
    async evaluate(expression) {
      const result = await send("Runtime.evaluate", {
        expression,
        awaitPromise: true,
        returnByValue: true,
      });
      if (result.exceptionDetails)
        throw Error(
          result.exceptionDetails.exception?.description ??
            result.exceptionDetails.text,
        );
      return result.result.value;
    },
    /** Waits until an expression is true in the page. */
    async until(expression, seconds = 30) {
      const deadline = Date.now() + seconds * 1000;
      while (Date.now() < deadline) {
        if (await studio.evaluate(`!!(${expression})`)) return;
        await sleep(100);
      }
      throw Error(`Still waiting after ${seconds} s for: ${expression}`);
    },
    /**
     * Where something is on the page. `what` is a CSS selector, or
     * "text:Label" for the smallest visible element with exactly that text,
     * or "js:expression" for anything else that yields an element.
     */
    async find(what, { dx = 0.5, dy = 0.5 } = {}) {
      const expression = what.startsWith("js:")
        ? what.slice(3)
        : what.startsWith("text:")
          ? `[...document.querySelectorAll("button, a, [role=button], [role=tab], [role=menuitem], [role=menuitemradio], [role=switch], label, summary, span, div, strong, b")].filter((e) => e.textContent.trim() === ${JSON.stringify(what.slice(5))} && e.getClientRects().length).sort((a, b) => a.textContent.length - b.textContent.length || (a.contains(b) ? 1 : -1))[0]`
          : `document.querySelector(${JSON.stringify(what)})`;
      const box = await studio.evaluate(
        `(() => { const e = ${expression}; if (!e) return null; e.scrollIntoView({ block: "nearest", inline: "nearest" }); const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`,
      );
      if (!box) throw Error(`Nothing on the page matches ${what}`);
      return { x: box.x + box.w * dx, y: box.y + box.h * dy, box };
    },
    /** Glides the pointer to a point, easing in and out like a hand does. */
    async glide(x, y, ms) {
      const from = { ...mouse };
      const distance = Math.hypot(x - from.x, y - from.y);
      const time = ms ?? Math.min(900, 260 + distance * 0.9);
      const started = Date.now();
      // Paced by the clock, so a busy page makes the move coarser, not slower.
      for (;;) {
        const t = Math.min(1, (Date.now() - started) / time),
          e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
        mouse = { x: from.x + (x - from.x) * e, y: from.y + (y - from.y) * e };
        await send("Input.dispatchMouseEvent", {
          type: "mouseMoved",
          x: mouse.x,
          y: mouse.y,
          buttons: studio.held ? 1 : 0,
          button: studio.held ? "left" : "none",
        });
        if (t >= 1) break;
        await sleep(10);
      }
    },
    async moveTo(what, options) {
      const p = await studio.find(what, options);
      await studio.glide(p.x, p.y, options?.ms);
      return p;
    },
    async down() {
      studio.held = true;
      await send("Input.dispatchMouseEvent", {
        type: "mousePressed",
        ...mouse,
        button: "left",
        buttons: 1,
        clickCount: 1,
      });
    },
    async up() {
      studio.held = false;
      await send("Input.dispatchMouseEvent", {
        type: "mouseReleased",
        ...mouse,
        button: "left",
        buttons: 0,
        clickCount: 1,
      });
    },
    /** Moves to something, pauses the way people do, and clicks it. */
    async click(what, options = {}) {
      await studio.moveTo(what, options);
      await sleep(options.before ?? 180);
      await studio.down();
      await sleep(options.hold ?? 70);
      await studio.up();
      await sleep(options.after ?? 350);
    },
    /** Presses on one thing and lets go on another point. */
    async drag(what, to, options = {}) {
      await studio.moveTo(what, options);
      await sleep(200);
      await studio.down();
      await sleep(140);
      const target = typeof to === "string" ? await studio.find(to, options.to) : to;
      await studio.glide(mouse.x + 6, mouse.y + 6, 80);
      await studio.glide(target.x, target.y, options.ms ?? 900);
      await sleep(options.settle ?? 260);
      await studio.up();
      await sleep(options.after ?? 400);
    },
    async type(text, perKey = 70) {
      for (const char of text) {
        await send("Input.insertText", { text: char });
        await sleep(perKey);
      }
    },
    async key(key, code = key, keyCode = 0) {
      const base = { key, code, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode };
      await send("Input.dispatchKeyEvent", { type: "keyDown", ...base });
      await send("Input.dispatchKeyEvent", { type: "keyUp", ...base });
    },
    async shot(name) {
      const { data } = await send("Page.captureScreenshot", { format: "png" });
      const file = path.join(workDir, name);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, Buffer.from(data, "base64"));
      return file;
    },
    /**
     * Records what the page draws until stop() is called. Frames are kept
     * with the moment each was drawn, and turned into an even 30 frames a
     * second afterwards (see film.mjs).
     */
    async record(name) {
      const folder = path.join(workDir, "takes", name);
      fs.rmSync(folder, { recursive: true, force: true });
      fs.mkdirSync(folder, { recursive: true });
      const frames = [];
      const started = Date.now();
      listeners.set("Page.screencastFrame", (p) => {
        void send("Page.screencastFrameAck", { sessionId: p.sessionId });
        // Seconds into the take at which this frame was drawn.
        const at = Math.max(0, p.metadata.timestamp - started / 1000);
        const file = `f${String(frames.length).padStart(6, "0")}.jpg`;
        fs.writeFileSync(path.join(folder, file), Buffer.from(p.data, "base64"));
        frames.push({ file, at });
      });
      await send("Page.startScreencast", {
        format: "jpeg",
        quality: 93,
        maxWidth: Math.round(width * scale),
        maxHeight: Math.round(height * scale),
        everyNthFrame: 1,
      });
      const marks = [];
      return {
        /** Notes a moment in the take, for lining pictures up with words. */
        mark(label) {
          marks.push({ label, at: (Date.now() - started) / 1000 });
        },
        seconds: () => (Date.now() - started) / 1000,
        async stop() {
          await sleep(120);
          await send("Page.stopScreencast");
          listeners.delete("Page.screencastFrame");
          const length = (Date.now() - started) / 1000;
          fs.writeFileSync(
            path.join(folder, "take.json"),
            JSON.stringify({ name, length, marks, frames }, null, 1),
          );
          return { folder, length, frames: frames.length, marks };
        },
      };
    },
    async close() {
      try {
        socket.close();
      } catch {}
      const gone = new Promise((resolve) => chrome.once("exit", resolve));
      chrome.kill();
      server.close();
      await Promise.race([gone, sleep(3000)]);
      // Chrome can hold its profile for a moment after it closes.
      for (let i = 0; i < 10; i++) {
        try {
          fs.rmSync(profile, { recursive: true, force: true });
          break;
        } catch {
          await sleep(400);
        }
      }
    },
  };
  return studio;
}
