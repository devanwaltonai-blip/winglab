// Run on the computer connected to TELLO-xxxx Wi-Fi. Never expose this port to a LAN.
import http from "node:http";
import dgram from "node:dgram";
import { spawn } from "node:child_process";
import { WebSocketServer, WebSocket } from "ws";
import ffmpeg from "ffmpeg-static";
import {
  flightCommand,
  rcCommand,
  parseTelemetry,
  allowedOrigin,
} from "./protocol.mjs";
const PORT = Number(process.env.WINGLAB_BRIDGE_PORT) || 8787;
const DRONE = process.env.WINGLAB_DRONE_HOST || "192.168.10.1";
const udp = dgram.createSocket("udp4"),
  state = dgram.createSocket("udp4");
let owner = null,
  connected = false,
  armed = false,
  airborne = false,
  pending = null,
  lastHeartbeat = 0,
  lastTelemetry = 0,
  telemetry = {},
  decoder = null,
  latestFrame = null,
  lastFrameAt = 0,
  landing = false,
  uncertain = false,
  armedAt = 0,
  landingUntil = 0;
let lastRCAt = 0,
  rcActive = false;
const viewers = new Set();
const send = (data) => {
  if (owner?.readyState === WebSocket.OPEN) owner.send(JSON.stringify(data));
};
const raw = (command) => udp.send(command, 8889, DRONE);
function request(command, timeout = 12000) {
  if (pending)
    return Promise.reject(Error("The drone is still finishing a command."));
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending = null;
      uncertain = true;
      reject(
        Error(
          "Drone reply timed out. Use Land and reconnect before continuing.",
        ),
      );
    }, timeout);
    pending = { resolve, reject, timer };
    udp.send(command, 8889, DRONE, (e) => {
      if (e && pending) {
        clearTimeout(timer);
        pending = null;
        reject(e);
      }
    });
  });
}
udp.on("message", (message, info) => {
  if (info.address !== DRONE || info.port !== 8889) return;
  const answer = message.toString().trim();
  if (pending) {
    const job = pending;
    pending = null;
    clearTimeout(job.timer);
    answer.startsWith("error")
      ? job.reject(Error(answer))
      : job.resolve(answer);
  }
});
function safeLand(reason) {
  armed = false;
  rcActive = false;
  if (!airborne || landing) return;
  landing = true;
  landingUntil = Date.now() + 2500;
  send({ type: "notice", message: reason });
  raw("rc 0 0 0 0");
  setTimeout(() => raw("land"), 150);
  setTimeout(() => raw("land"), 1800);
  setTimeout(() => {
    landing = false;
  }, 5000);
}
function videoStart() {
  if (decoder) return;
  const process = spawn(
    ffmpeg,
    [
      "-hide_banner",
      "-loglevel",
      "error",
      "-fflags",
      "nobuffer",
      "-flags",
      "low_delay",
      "-probesize",
      "32768",
      "-analyzeduration",
      "0",
      "-f",
      "h264",
      "-i",
      "udp://0.0.0.0:11111?fifo_size=1000000&overrun_nonfatal=1",
      "-vf",
      "fps=8,scale=640:-1",
      "-f",
      "image2pipe",
      "-vcodec",
      "mjpeg",
      "-q:v",
      "5",
      "pipe:1",
    ],
    { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] },
  );
  decoder = process;
  let buffer = Buffer.alloc(0);
  process.stdout.on("data", (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
    let start = buffer.indexOf(Buffer.from([255, 216])),
      end = buffer.indexOf(Buffer.from([255, 217]), start + 2);
    while (start >= 0 && end > start) {
      latestFrame = buffer.subarray(start, end + 2);
      lastFrameAt = Date.now();
      for (const res of viewers) {
        if (!res.writableNeedDrain)
          res.write(
            Buffer.concat([
              Buffer.from(
                `--winglab\r\nContent-Type: image/jpeg\r\nContent-Length: ${latestFrame.length}\r\n\r\n`,
              ),
              latestFrame,
              Buffer.from("\r\n"),
            ]),
          );
      }
      buffer = buffer.subarray(end + 2);
      start = buffer.indexOf(Buffer.from([255, 216]));
      end = buffer.indexOf(Buffer.from([255, 217]), start + 2);
    }
    if (buffer.length > 2e6) buffer = Buffer.alloc(0);
  });
  process.stderr.on("data", () => {});
  process.on("error", (e) =>
    send({ type: "notice", message: "Video decoder: " + e.message }),
  );
  process.on("exit", () => {
    if (decoder === process) {
      decoder = null;
      latestFrame = null;
      send({
        type: "notice",
        message: "Drone video stopped. Reconnect to restart it.",
      });
    }
  });
}
const server = http.createServer((req, res) => {
  if (!allowedOrigin(req.headers.origin || "", process.env.WINGLAB_ORIGIN)) {
    res.writeHead(403).end("Open Winglab on localhost.");
    return;
  }
  res.setHeader("Access-Control-Allow-Origin", req.headers.origin);
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Expose-Headers", "X-Frame-Age");
  res.setHeader("Cache-Control", "no-store");
  if (req.url === "/video" && connected) {
    res.writeHead(200, {
      "Content-Type": "multipart/x-mixed-replace; boundary=winglab",
    });
    viewers.add(res);
    req.on("close", () => viewers.delete(res));
    return;
  }
  if (req.url === "/frame") {
    if (connected && latestFrame && Date.now() - lastFrameAt < 2000)
      res
        .writeHead(200, {
          "Content-Type": "image/jpeg",
          "X-Frame-Age": String(Date.now() - lastFrameAt),
        })
        .end(latestFrame);
    else
      res
        .writeHead(503, { "Content-Type": "application/json" })
        .end(JSON.stringify({ error: "Waiting for a fresh video frame." }));
    return;
  }
  res
    .writeHead(200, { "Content-Type": "application/json" })
    .end(
      JSON.stringify({
        app: "winglab",
        protocol: 2,
        connected,
        video: !!latestFrame,
      }),
    );
});
const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 });
server.on("upgrade", (req, socket, head) => {
  if (
    !allowedOrigin(req.headers.origin || "", process.env.WINGLAB_ORIGIN) ||
    owner
  ) {
    socket.end("HTTP/1.1 403 Forbidden\r\n\r\n");
    return;
  }
  wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws, req));
});
wss.on("connection", (ws) => {
  owner = ws;
  lastHeartbeat = Date.now();
  send({
    type: "bridge",
    message: "Local bridge ready. Join the Tello Wi-Fi, then connect.",
  });
  ws.on("message", async (data) => {
    let msg;
    try {
      msg = JSON.parse(data.toString());
    } catch {
      return;
    }
    if (msg.type === "heartbeat") {
      lastHeartbeat = Date.now();
      return;
    }
    try {
      if (msg.type === "connect") {
        if (pending || airborne || landing || Date.now() < landingUntil)
          throw Error("Wait for landing to finish before reconnecting.");
        send({ type: "connecting", message: "Looking for Tello on Wi-Fi…" });
        const reply = await request("command", 7000);
        if (reply !== "ok") throw Error("Tello did not enter SDK mode.");
        send({ type: "connecting", message: "Checking Tello battery…" });
        const battery = Number(await request("battery?"));
        if (!Number.isFinite(battery))
          throw Error("Tello battery could not be read.");
        telemetry.bat = battery;
        connected = true;
        armed = false;
        uncertain = false;
        videoStart();
        send({ type: "connecting", message: "Opening the Tello camera…" });
        await request("streamon");
        send({ type: "connected", telemetry });
      } else if (msg.type === "arm") {
        if (
          !connected ||
          uncertain ||
          landing ||
          Date.now() < landingUntil ||
          Date.now() - lastTelemetry > 3000 ||
          telemetry.bat < 25
        )
          throw Error(
            "Fresh telemetry and at least 25% battery are needed. Wait for landing and reconnect if the last command timed out.",
          );
        armed = true;
        armedAt = Date.now();
        send({ type: "result", id: msg.id, ok: true });
      } else if (msg.type === "rc") {
        if (
          !connected ||
          !armed ||
          !airborne ||
          uncertain ||
          landing ||
          Date.now() - lastTelemetry > 2000 ||
          Date.now() - lastHeartbeat > 3000
        )
          throw Error(
            "RC control requires an armed airborne Tello with fresh telemetry.",
          );
        const values = [...msg.rc];
        rcCommand(values);
        if (
          (telemetry.h < 25 && values[2] < 0) ||
          (telemetry.h > 190 && values[2] > 0)
        )
          values[2] = 0;
        raw(rcCommand(values));
        lastRCAt = Date.now();
        rcActive = values.some((v) => v !== 0);
      } else if (msg.type === "command") {
        const command = flightCommand(msg.action, msg.value, msg.direction);
        if (["land", "emergency"].includes(command)) {
          armed = false;
          uncertain = true;
          rcActive = false;
          raw("rc 0 0 0 0");
          raw(command);
          if (command === "land") {
            landing = true;
            landingUntil = Date.now() + 2500;
          }
          send({ type: "result", id: msg.id, ok: true });
          return;
        }
        if (
          !connected ||
          !armed ||
          uncertain ||
          landing ||
          Date.now() - lastTelemetry > 3000 ||
          Date.now() - lastHeartbeat > 3500
        )
          throw Error(
            "Flight is disarmed or telemetry is stale. Reconnect and run again.",
          );
        if (telemetry.bat < 20) {
          safeLand("Battery low. Landing.");
          throw Error("Battery too low.");
        }
        if (command === "stop") {
          raw("rc 0 0 0 0");
          rcActive = false;
          send({ type: "result", id: msg.id, ok: true });
          return;
        }
        if (msg.action === "move" && ["up", "down"].includes(msg.direction)) {
          const target =
            telemetry.h + msg.value * (msg.direction === "up" ? 1 : -1);
          if (target < 20 || target > 200)
            throw Error(
              "Keep classroom flight altitude between 20 and 200 cm.",
            );
        }
        if (command === "takeoff") {
          if (airborne) throw Error("The drone is already airborne.");
          airborne = true;
        } else if (!airborne && msg.action !== "speed")
          throw Error("Add a take off block first.");
        const reply = await request(
          command,
          command === "takeoff" ? 18000 : 12000,
        );
        if (reply !== "ok") throw Error("Unexpected drone reply: " + reply);
        send({ type: "result", id: msg.id, ok: true });
      } else if (msg.type === "disarm") {
        armed = false;
      }
    } catch (error) {
      if (msg.type === "connect") connected = false;
      if (msg.type === "command") safeLand("Command failed. Landing.");
      send({ type: "result", id: msg.id, ok: false, error: error.message });
    }
  });
  ws.on("close", () => {
    safeLand("Winglab disconnected. Landing.");
    owner = null;
    connected = false;
    armed = false;
    const process = decoder;
    decoder = null;
    latestFrame = null;
    process?.kill();
    for (const res of viewers) res.end();
    viewers.clear();
  });
  ws.on("error", () => {});
});
state.on("message", (message, info) => {
  if (info.address !== DRONE) return;
  const reading = parseTelemetry(message.toString());
  if (
    !Number.isFinite(reading.bat) ||
    !Number.isFinite(reading.h) ||
    reading.bat < 0 ||
    reading.bat > 100
  )
    return;
  telemetry = reading;
  lastTelemetry = Date.now();
  if (landing && telemetry.h === 0) {
    airborne = false;
    landing = false;
    if (!pending) uncertain = false;
  }
  send({ type: "telemetry", telemetry });
});
for (const [name, socket] of [
  ["command", udp],
  ["state", state],
])
  socket.on("error", (e) => {
    console.error(`${name}: ${e.message}`);
    safeLand("Bridge socket error. Landing.");
  });
try {
  await Promise.all(
    [
      [udp, 0],
      [state, 8890],
    ].map(
      ([socket, port]) =>
        new Promise((resolve, reject) => {
          socket.once("error", reject);
          socket.bind(port, "0.0.0.0", () => {
            socket.removeListener("error", reject);
            resolve();
          });
        }),
    ),
  );
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
setInterval(() => {
  if (rcActive && Date.now() - lastRCAt > 500) {
    raw("rc 0 0 0 0");
    rcActive = false;
  }
}, 100).unref();
setInterval(() => {
  if (!airborne) return;
  if (Date.now() - lastHeartbeat > 4000 || Date.now() - lastTelemetry > 5000)
    safeLand("Connection lost. Requesting landing.");
  else if (Date.now() - armedAt > 90000)
    safeLand("90-second flight limit reached. Landing.");
  else if (telemetry.bat < 20) safeLand("Battery low. Landing.");
}, 1000).unref();
server.listen(PORT, "127.0.0.1", () =>
  console.log(
    `Winglab Tello bridge: ws://127.0.0.1:${PORT}\nJoin TELLO-xxxx Wi-Fi, open http://localhost:3000/winglab/, and choose Connect Tello.\nOnly local pages can connect. One pilot at a time. Ctrl+C closes the bridge.`,
  ),
);
function shutdown() {
  safeLand("Bridge closing. Landing.");
  decoder?.kill();
  setTimeout(() => process.exit(0), 2300);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
process.on("disconnect", shutdown);
process.on("message", (message) => {
  if (message?.type === "shutdown") shutdown();
});
