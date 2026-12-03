// Starts the packaged app and checks it from the outside, the way a person
// would meet it: the window opens, the page and its models are served, the
// editor and simulator appear, the drone service starts, and closing the
// window stops everything.
//
//   npm run smoke                  the app "npm run dist" just packaged
//   npm run smoke -- path/to/app   a particular copy
//   npm run smoke -- --no-bridge   skip starting the drone service (on a
//                                  Windows PC that step raises a firewall
//                                  question)
//
// It cannot check a real camera or a real drone.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const mac = process.platform === "darwin";
const args = process.argv.slice(2);
const withBridge = !args.includes("--no-bridge");
const given = args.find((a) => !a.startsWith("--"));
const work = mac
  ? path.join(os.homedir(), "Library", "Caches", "winglab-desktop-build")
  : path.join(process.env.LOCALAPPDATA ?? os.tmpdir(), "winglab-desktop-build");
const exe =
  given ??
  (mac
    ? path.join(
        work,
        process.arch === "arm64" ? "mac-arm64" : "mac",
        "Winglab.app",
        "Contents",
        "MacOS",
        "Winglab",
      )
    : path.join(work, "win-unpacked", "Winglab.exe"));
if (!fs.existsSync(exe)) {
  console.error(`No packaged app at ${exe}. Run "npm run dist" first.`);
  process.exit(1);
}

const PAGE = "http://127.0.0.1:38710/winglab/";
const DEBUG_PORT = 9477;
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "winglab-smoke-"));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let failed = false;
const pass = (text) => console.log(`  ok    ${text}`);
function fail(text) {
  failed = true;
  console.log(`  FAIL  ${text}`);
}

async function until(what, seconds, attempt) {
  const deadline = Date.now() + seconds * 1000;
  let last;
  while (Date.now() < deadline) {
    try {
      const value = await attempt();
      if (value) return value;
    } catch (error) {
      last = error;
    }
    await sleep(300);
  }
  throw Error(`${what} (waited ${seconds} s)${last ? ": " + last.message : ""}`);
}

console.log(`Checking ${exe}`);
const app = spawn(
  exe,
  [`--remote-debugging-port=${DEBUG_PORT}`, `--user-data-dir=${profile}`],
  {
    env: { ...process.env, WINGLAB_NO_PROMPTS: "1" },
    stdio: ["ignore", "inherit", "inherit"],
  },
);
let exited = false;
app.on("exit", () => {
  exited = true;
});
app.on("error", (error) => {
  exited = true;
  fail(`the app could not be started: ${error.message}`);
});

/** A minimal DevTools connection to the app's window. */
async function connect() {
  const target = await until("the app's window never appeared", 60, async () => {
    const list = await (
      await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`)
    ).json();
    return list.find((t) => t.type === "page" && t.url.includes("/winglab/"));
  });
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", () => reject(Error("no DevTools socket")), {
      once: true,
    });
  });
  let next = 0;
  const waiting = new Map();
  const errors = [];
  socket.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);
    if (message.method === "Runtime.exceptionThrown")
      errors.push(
        message.params.exceptionDetails.exception?.description ??
          message.params.exceptionDetails.text,
      );
    const done = waiting.get(message.id);
    if (!done) return;
    waiting.delete(message.id);
    done(message);
  });
  const send = (method, params = {}) =>
    new Promise((resolve) => {
      const id = ++next;
      waiting.set(id, resolve);
      socket.send(JSON.stringify({ id, method, params }));
    });
  await send("Runtime.enable");
  return {
    errors,
    async evaluate(expression) {
      const { result } = await send("Runtime.evaluate", {
        expression,
        awaitPromise: true,
        returnByValue: true,
      });
      if (result?.exceptionDetails)
        throw Error(
          result.exceptionDetails.exception?.description ??
            result.exceptionDetails.text,
        );
      return result?.result?.value;
    },
    close: () => socket.close(),
  };
}

try {
  await until("the app never served its page", 60, async () => {
    if (exited) throw Error("the app closed straight away");
    return (await fetch(PAGE)).ok;
  });
  pass("the app starts and serves the page");

  for (const [file, least] of [
    ["app.js", 1_000_000],
    ["app.css", 10_000],
    ["model/model.json", 10_000],
    ["model/group1-shard1of1.bin", 1_000_000],
    ["vision/objects/model.json", 10_000],
    ["vision/gesture_recognizer.task", 1_000_000],
    ["vision/wasm/vision_wasm_internal.wasm", 1_000_000],
  ]) {
    const response = await fetch(PAGE + file);
    const size = (await response.arrayBuffer()).byteLength;
    if (response.ok && size >= least) pass(`${file} (${Math.round(size / 1024)} KB)`);
    else fail(`${file}: status ${response.status}, ${size} bytes`);
  }

  const page = await connect();
  await until("the editor never appeared", 60, () =>
    page.evaluate(
      `!!document.querySelector(".topbar") && document.querySelectorAll(".code-block").length > 0`,
    ),
  );
  pass("the editor opens with the starter program");
  const canvases = await page.evaluate(`document.querySelectorAll("canvas").length`);
  if (canvases > 0) pass("the simulator is drawn");
  else fail("no simulator canvas");
  const version = await page.evaluate(`navigator.userAgent`);
  console.log(`        ${version}`);

  if (withBridge) {
    const started = await page.evaluate(
      `fetch("/api/winglab/bridge/start", { method: "POST" }).then(async (r) => r.status + " " + (await r.text()))`,
    );
    if (started.startsWith("200")) pass("the drone service starts");
    else fail(`the drone service did not start: ${started}`);
    const status = await page.evaluate(
      `fetch("/api/winglab/bridge/status").then((r) => r.text())`,
    );
    if (JSON.parse(status).ready) pass("the drone service answers");
    else fail(`the drone service is not ready: ${status}`);
  }

  await sleep(1500);
  if (page.errors.length)
    fail(`the page reported errors:\n        ${page.errors.join("\n        ")}`);
  else pass("no errors on the page");

  // Close the window the way a person would, and see that everything stops.
  void page.evaluate(`window.close()`).catch(() => {});
  await until("the app did not close", 20, () => exited).then(
    () => pass("closing the window closes the app"),
    (error) => fail(error.message),
  );
  page.close();
  if (withBridge) {
    await sleep(500);
    const still = await fetch("http://127.0.0.1:8787/", {
      signal: AbortSignal.timeout(1000),
    }).then(
      () => true,
      () => false,
    );
    if (still) fail("the drone service kept running after the app closed");
    else pass("the drone service stops with the app");
  }
} catch (error) {
  fail(error.message);
} finally {
  if (!exited) app.kill();
  await sleep(500);
  fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
}

console.log(failed ? "The packaged app failed its checks." : "The packaged app works.");
process.exit(failed ? 1 : 0);
