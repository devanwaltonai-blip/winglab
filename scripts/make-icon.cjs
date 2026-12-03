"use strict";
// Draws the app icons from the wing mark:
//   build/icon.png      512 px, Windows (window, taskbar)
//   build/icon.ico      the same picture for Windows shortcuts
//   build/icon-mac.png  1024 px with the margin macOS icons carry
// Run with: npm run icon
const { app, BrowserWindow } = require("electron");
const fs = require("node:fs");
const path = require("node:path");

const OUT = path.join(__dirname, "..", "build");

// `inset` is the empty margin around the tile, in the mark's own 48-unit grid.
function svg(size, inset, id) {
  const side = 48 - inset * 2,
    scale = side / 44;
  return `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="${size}" height="${size}">
  <defs>
    <linearGradient id="sky-${id}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#3a9bff"/>
      <stop offset="1" stop-color="#0b3fa6"/>
    </linearGradient>
  </defs>
  <g transform="translate(24 24) scale(${scale}) translate(-24 -24)">
    <rect x="2" y="2" width="44" height="44" rx="11" fill="url(#sky-${id})"/>
    <path d="m9 15.5 15 23 15-23-15 7.8ZM9 15.5l15-6 15 6M24 9.5v13.8"
          fill="none" stroke="#fff" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/>
    <circle cx="24" cy="23.3" r="3.4" fill="#fff"/>
  </g>
</svg>`;
}

/**
 * Renders both pictures side by side in one hidden window and hands back the
 * frame, with how many screen pixels make up one unit of its layout.
 */
function draw() {
  return new Promise((resolve, reject) => {
    const win = new BrowserWindow({
      width: 1536,
      height: 1024,
      show: false,
      frame: false,
      transparent: true,
      useContentSize: true,
      webPreferences: { offscreen: true },
    });
    const giveUp = setTimeout(
      () => reject(Error("The icons could not be drawn.")),
      20000,
    );
    let loaded = false,
      done = false;
    // An offscreen window hands over each frame it paints.
    win.webContents.on("paint", (_event, _dirty, image) => {
      if (!loaded || done || image.isEmpty()) return;
      done = true;
      clearTimeout(giveUp);
      resolve({ image, scale: image.getSize().width / 1536 });
    });
    win.webContents.once("did-finish-load", () => {
      // Wait for the finished picture, then ask for one more frame.
      setTimeout(() => {
        loaded = true;
        win.webContents.invalidate();
      }, 600);
    });
    void win.loadURL(
      "data:text/html;charset=utf-8," +
        encodeURIComponent(
          `<body style="margin:0;background:transparent;overflow:hidden;display:flex;align-items:flex-start">${svg(1024, 4.7, "mac")}${svg(512, 2, "win")}</body>`,
        ),
    );
  });
}

/** An .ico is a small table of contents followed by one PNG per size. */
function ico(image) {
  const pictures = [16, 24, 32, 48, 64, 256].map((size) => ({
    size,
    png: image.resize({ width: size, height: size, quality: "best" }).toPNG(),
  }));
  const header = Buffer.alloc(6 + 16 * pictures.length);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(pictures.length, 4);
  let offset = header.length;
  pictures.forEach(({ size, png }, i) => {
    const at = 6 + 16 * i;
    header.writeUInt8(size === 256 ? 0 : size, at);
    header.writeUInt8(size === 256 ? 0 : size, at + 1);
    header.writeUInt16LE(1, at + 4);
    header.writeUInt16LE(32, at + 6);
    header.writeUInt32LE(png.length, at + 8);
    header.writeUInt32LE(offset, at + 12);
    offset += png.length;
  });
  return Buffer.concat([header, ...pictures.map((p) => p.png)]);
}

app.whenReady().then(async () => {
  try {
    fs.mkdirSync(OUT, { recursive: true });
    const { image, scale } = await draw();
    const cut = (x, size) =>
      image
        .crop({
          x: Math.round(x * scale),
          y: 0,
          width: Math.round(size * scale),
          height: Math.round(size * scale),
        })
        .resize({ width: size, height: size, quality: "best" });
    // Apple's icon grid leaves about a tenth of the canvas empty on each side,
    // so the Mac picture is drawn with a wider margin.
    fs.writeFileSync(path.join(OUT, "icon-mac.png"), cut(0, 1024).toPNG());
    const windows = cut(1024, 512);
    fs.writeFileSync(path.join(OUT, "icon.png"), windows.toPNG());
    fs.writeFileSync(path.join(OUT, "icon.ico"), ico(windows));
    console.log("Wrote icon.png, icon.ico and icon-mac.png in", OUT);
    app.exit(0);
  } catch (error) {
    console.error(error.message);
    app.exit(1);
  }
});
