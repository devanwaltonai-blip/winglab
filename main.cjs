"use strict";
/*
  Winglab+ for the desktop.

  Everything the web version gets from a server lives inside this app:
    - the Winglab page and its vision models (web/winglab), served from this
      computer only, so the page works with no internet;
    - the drone bridge (bridge/index.mjs), started on demand as a separate
      process so it can land the drone even if the window goes away.

  Joining the Tello's Wi-Fi therefore cuts the laptop off from nothing the
  app needs.
*/
const {
  app,
  BrowserWindow,
  Menu,
  dialog,
  powerSaveBlocker,
  shell,
  systemPreferences,
} = require("electron");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");

const ROOT = __dirname;
const SITE = path.join(ROOT, "web", "winglab");
const BRIDGE = path.join(ROOT, "bridge", "index.mjs");
// A fixed address keeps saved projects (which browsers file by address) in
// the same place every launch. The spares are only for a busy port.
const PAGE_PORTS = [38710, 38711, 38712, 38713];
const BRIDGE_PORT = 8787;
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".wasm": "application/wasm",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
};

const MAC = process.platform === "darwin";

app.setName("Winglab");
app.setAppUserModelId("app.winglab.desktop");

let win = null,
  origin = "",
  bridge = null,
  quitting = false;

/** Starts, reuses and stops the local drone service. */
function createBridge() {
  let child = null,
    starting = null,
    failure = "",
    awake = null;
  async function probe() {
    try {
      const response = await fetch(`http://127.0.0.1:${BRIDGE_PORT}/`, {
        headers: { Origin: origin },
        signal: AbortSignal.timeout(500),
      });
      const data = await response.json();
      return response.ok && data.app === "winglab" && data.protocol === 2
        ? data
        : null;
    } catch {
      return null;
    }
  }
  function start() {
    if (starting) return starting;
    starting = (async () => {
      if (await probe()) return;
      failure = "";
      // The app's own program doubles as the runtime for the bridge.
      const service = spawn(process.execPath, [BRIDGE], {
        cwd: ROOT,
        windowsHide: true,
        stdio: ["ignore", "pipe", "pipe", "ipc"],
        env: {
          ...process.env,
          ELECTRON_RUN_AS_NODE: "1",
          WINGLAB_BRIDGE_PORT: String(BRIDGE_PORT),
        },
      });
      child = service;
      // A napping app sends its heartbeats late, and the bridge lands the
      // drone when they stop. Stay awake while the drone service is up.
      if (awake === null)
        awake = powerSaveBlocker.start("prevent-app-suspension");
      let details = "";
      service.stderr?.on("data", (data) => {
        details = (details + data.toString()).slice(-2000);
      });
      service.stdout?.on("data", () => {});
      service.on("error", () => {
        failure =
          "The drone service could not start. Close Winglab, open it again, and retry.";
      });
      service.on("exit", () => {
        if (child === service) child = null;
        if (awake !== null) {
          powerSaveBlocker.stop(awake);
          awake = null;
        }
        failure = details.includes("EADDRINUSE")
          ? "Another drone app is using a Tello port. Close that app, then try again."
          : failure || "The drone service stopped. Try connecting again.";
      });
      const deadline = Date.now() + 8000;
      while (Date.now() < deadline) {
        if (await probe()) return;
        if (failure) throw Error(failure);
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      service.kill();
      throw Error(
        "The drone service is taking too long. Close other drone apps and try again.",
      );
    })().finally(() => {
      starting = null;
    });
    return starting;
  }
  return {
    start,
    async status() {
      return { ready: !!(await probe()), starting: !!starting, error: failure };
    },
    running: () => !!child,
    /** Asks the bridge to land and close, and waits until it has. */
    stop() {
      const owned = child;
      child = null;
      if (!owned) return Promise.resolve();
      return new Promise((resolve) => {
        const timer = setTimeout(() => {
          owned.kill();
          resolve();
        }, 3500);
        owned.once("exit", () => {
          clearTimeout(timer);
          resolve();
        });
        // Killing a process is instant on Windows; asking first gives the
        // bridge time to send its landing commands.
        if (owned.connected) owned.send({ type: "shutdown" }, () => {});
        else owned.kill();
      });
    },
  };
}

/** Only this computer's own Winglab page may use the drone controls. */
function isLocalPilot(req) {
  if (
    !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(
      req.socket.remoteAddress ?? "",
    )
  )
    return false;
  try {
    const host = new URL("http://" + req.headers.host);
    if (!["localhost", "127.0.0.1", "[::1]"].includes(host.hostname))
      return false;
    if (req.headers.origin && new URL(req.headers.origin).host !== host.host)
      return false;
    return req.headers["sec-fetch-site"] !== "cross-site";
  } catch {
    return false;
  }
}

function json(res, status, body) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(body));
}

async function handle(req, res) {
  const url = new URL(req.url ?? "/", "http://localhost");
  if (url.pathname.startsWith("/api/winglab/")) {
    if (!isLocalPilot(req))
      return json(res, 403, { error: "Open Winglab on this computer." });
    if (url.pathname === "/api/winglab/bridge/status" && req.method === "GET")
      return json(res, 200, await bridge.status());
    if (url.pathname === "/api/winglab/bridge/start" && req.method === "POST") {
      try {
        await bridge.start();
        return json(res, 200, { ready: true });
      } catch (error) {
        return json(res, 503, { error: error.message });
      }
    }
    return json(res, 404, { error: "Not found." });
  }
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405).end();
    return;
  }
  if (url.pathname === "/" || url.pathname === "/winglab") {
    res.writeHead(302, { Location: "/winglab/" }).end();
    return;
  }
  if (!url.pathname.startsWith("/winglab/")) {
    res.writeHead(404).end("Not found");
    return;
  }
  let relative;
  try {
    relative = decodeURIComponent(url.pathname.slice("/winglab/".length));
  } catch {
    res.writeHead(400).end();
    return;
  }
  const file = path.join(SITE, relative || "index.html");
  if (file !== SITE && !file.startsWith(SITE + path.sep)) {
    res.writeHead(403).end();
    return;
  }
  fs.stat(file, (error, stats) => {
    if (error || !stats.isFile()) {
      res.writeHead(404).end("Not found");
      return;
    }
    res.writeHead(200, {
      "Content-Type":
        TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream",
      "Content-Length": stats.size,
      "Cache-Control": "no-cache",
      "X-Content-Type-Options": "nosniff",
    });
    if (req.method === "HEAD") res.end();
    else fs.createReadStream(file).pipe(res);
  });
}

/** Serves the page to this computer only, on the first free port. */
function listen(index = 0) {
  return new Promise((resolve, reject) => {
    if (index >= PAGE_PORTS.length) {
      reject(Error("Winglab could not find a free port on this computer."));
      return;
    }
    const server = http.createServer((req, res) => {
      handle(req, res).catch(() => {
        if (!res.headersSent) res.writeHead(500);
        res.end();
      });
    });
    server.once("error", () => resolve(listen(index + 1)));
    server.listen(PAGE_PORTS[index], "127.0.0.1", () => {
      server.removeAllListeners("error");
      resolve(PAGE_PORTS[index]);
    });
  });
}

function uniquePath(file) {
  if (!fs.existsSync(file)) return file;
  const { dir, name, ext } = path.parse(file);
  for (let n = 2; n < 1000; n++) {
    const next = path.join(dir, `${name} (${n})${ext}`);
    if (!fs.existsSync(next)) return next;
  }
  return path.join(dir, `${name}-${Date.now()}${ext}`);
}

function openWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 420,
    minHeight: 560,
    show: false,
    title: "Winglab+",
    backgroundColor: "#0a1020",
    autoHideMenuBar: true,
    icon: path.join(ROOT, "build", "icon.png"),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      // Keep heartbeats to the drone on time when another window is in front.
      backgroundThrottling: false,
    },
  });
  const contents = win.webContents,
    ses = contents.session;
  // The camera, and nothing else, for Winglab's own page only.
  const allowed = (permission, requester) =>
    requester === origin && ["media", "fullscreen"].includes(permission);
  ses.setPermissionRequestHandler((wc, permission, callback, details) => {
    let requester = "";
    try {
      requester = new URL(details.requestingUrl || wc.getURL()).origin;
    } catch {}
    if (!allowed(permission, requester)) callback(false);
    // macOS asks the person once, in its own dialog, before any app may use
    // the camera.
    else if (permission === "media" && MAC)
      systemPreferences
        .askForMediaAccess("camera")
        .then(callback, () => callback(false));
    else callback(true);
  });
  ses.setPermissionCheckHandler((_wc, permission, requester) =>
    allowed(permission, requester),
  );
  // Photos a program takes land in Downloads without interrupting a flight;
  // saving a project or a flight log asks where to put it.
  ses.on("will-download", (_event, item) => {
    const name = item.getFilename();
    if (/^winglab-photo/i.test(name))
      item.setSavePath(uniquePath(path.join(app.getPath("downloads"), name)));
    else
      item.setSaveDialogOptions({
        defaultPath: path.join(app.getPath("documents"), name),
      });
  });
  // The window only ever shows Winglab. Web links and Windows settings links
  // (such as the Wi-Fi settings shortcut) open outside it.
  const outside = (target) => {
    try {
      const url = new URL(target);
      if (
        (["http:", "https:"].includes(url.protocol) && url.origin !== origin) ||
        url.protocol === "ms-settings:"
      )
        void shell.openExternal(url.href);
    } catch {}
  };
  contents.setWindowOpenHandler(({ url }) => {
    outside(url);
    return { action: "deny" };
  });
  contents.on("will-navigate", (event, target) => {
    let inside = false;
    try {
      const url = new URL(target);
      inside = url.origin === origin && url.pathname.startsWith("/winglab/");
    } catch {}
    if (!inside) {
      event.preventDefault();
      outside(target);
    }
  });
  contents.on("render-process-gone", (_event, details) => {
    if (details.reason !== "clean-exit" && win && !win.isDestroyed())
      contents.reload();
  });
  win.once("ready-to-show", () => {
    win.show();
    // Skipped under test, where there is nobody to answer the question.
    if (!process.env.WINGLAB_NO_PROMPTS) setTimeout(offerShortcuts, 1500);
  });
  win.on("closed", () => {
    win = null;
  });
  void win.loadURL(origin + "/winglab/?tab=code");
}

/**
 * There is no installer, so the first time the app runs from a new place it
 * offers to add itself to the desktop and the Start menu.
 */
function shortcutPlaces() {
  return [
    app.getPath("desktop"),
    path.join(
      app.getPath("appData"),
      "Microsoft",
      "Windows",
      "Start Menu",
      "Programs",
    ),
  ];
}
function addShortcuts() {
  const failed = [];
  for (const folder of shortcutPlaces()) {
    const link = path.join(folder, "Winglab+.lnk");
    const made = shell.writeShortcutLink(
      link,
      fs.existsSync(link) ? "replace" : "create",
      {
        target: process.execPath,
        cwd: path.dirname(process.execPath),
        description: "Winglab+ flight studio",
        icon: path.join(ROOT, "build", "icon.ico"),
        iconIndex: 0,
        appUserModelId: "app.winglab.desktop",
      },
    );
    if (!made) failed.push(folder);
  }
  return failed;
}
async function offerShortcuts() {
  if (!app.isPackaged || process.platform !== "win32" || !win) return;
  const note = path.join(app.getPath("userData"), "shortcuts.json");
  try {
    // Asked already for this copy of the app.
    if (JSON.parse(fs.readFileSync(note, "utf8")).target === process.execPath)
      return;
  } catch {}
  const { response } = await dialog.showMessageBox(win, {
    type: "question",
    title: "Winglab+",
    message: "Add Winglab+ to the desktop and Start menu?",
    detail:
      "That makes it easy to open next time. You can delete the shortcuts whenever you like.",
    buttons: ["Add shortcuts", "Not now"],
    defaultId: 0,
    cancelId: 1,
  });
  if (response === 0) addShortcuts();
  try {
    fs.writeFileSync(note, JSON.stringify({ target: process.execPath }));
  } catch {}
}

function buildMenu() {
  const about = () =>
    dialog.showMessageBox(win, {
      type: "info",
      title: "About Winglab+",
      message: `Winglab+ ${app.getVersion()}`,
      detail:
        "Everything runs on this computer: your images, your model and the drone connection. No internet is needed.\n\nTo fly a real Tello: power it on, join its Wi-Fi (TELLO-XXXX) on this computer, then choose Connect Tello.",
      icon: path.join(ROOT, "build", "icon.png"),
      buttons: ["OK"],
    });
  const wifi = () => {
    if (!MAC) return void shell.openExternal("ms-settings:network-wifi");
    // The Wi-Fi pane moved in macOS 13; fall back to the older Network pane.
    shell
      .openExternal("x-apple.systempreferences:com.apple.wifi-settings-extension")
      .catch(() =>
        shell.openExternal(
          "x-apple.systempreferences:com.apple.preference.network",
        ),
      )
      .catch(() => {});
  };
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      // A Mac expects the app's own menu, and copy and paste only work in
      // text boxes when the menu offers them. Undo is left to the page,
      // which uses it for block edits.
      ...(MAC
        ? [
            { role: "appMenu" },
            {
              label: "Edit",
              submenu: [
                { role: "cut" },
                { role: "copy" },
                { role: "paste" },
                { role: "selectAll" },
              ],
            },
          ]
        : []),
      {
        label: "View",
        submenu: [
          { role: "zoomIn" },
          { role: "zoomIn", accelerator: "CommandOrControl+=", visible: false },
          { role: "zoomOut" },
          { role: "resetZoom" },
          { type: "separator" },
          { role: "togglefullscreen" },
          { type: "separator" },
          { role: "reload" },
          ...(app.isPackaged ? [] : [{ role: "toggleDevTools" }]),
        ],
      },
      ...(MAC ? [{ role: "windowMenu" }] : []),
      {
        label: "Help",
        submenu: [
          { label: "About Winglab+", click: about },
          ...(app.isPackaged && !MAC
            ? [
                {
                  label: "Add desktop and Start menu shortcuts",
                  click: () => {
                    const failed = addShortcuts();
                    dialog.showMessageBox(win, {
                      type: failed.length ? "warning" : "info",
                      title: "Winglab+",
                      message: failed.length
                        ? "Some shortcuts could not be added."
                        : "Shortcuts added.",
                      buttons: ["OK"],
                    });
                  },
                },
              ]
            : []),
          { label: "Open Wi-Fi settings", click: wifi },
        ],
      },
    ]),
  );
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });
  app.whenReady().then(async () => {
    if (!fs.existsSync(path.join(SITE, "index.html"))) {
      dialog.showErrorBox(
        "Winglab+ is not built yet",
        "Run “npm run sync” in this folder to copy Winglab in, then start again.",
      );
      app.quit();
      return;
    }
    try {
      origin = "http://127.0.0.1:" + (await listen());
    } catch (error) {
      dialog.showErrorBox("Winglab+ could not start", error.message);
      app.quit();
      return;
    }
    bridge = createBridge();
    buildMenu();
    if (MAC && !app.isPackaged)
      app.dock?.setIcon(path.join(ROOT, "build", "icon-mac.png"));
    openWindow();
  });
  app.on("window-all-closed", () => app.quit());
  // Give the bridge the moment it needs to land the drone before leaving.
  app.on("before-quit", (event) => {
    if (quitting || !bridge?.running()) return;
    event.preventDefault();
    quitting = true;
    bridge.stop().finally(() => app.quit());
  });
}
